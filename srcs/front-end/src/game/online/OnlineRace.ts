import Phaser from 'phaser';
import type OnlineClient from './OnlineClient';
import type { OpponentInfo, PositionUpdate, ServerMessage } from './protocol';
import PlayerAnimator from '../PlayerAnimator';
import type { PlayerState } from '../PlayerAnimator';
 
type EndMessage = Extract<ServerMessage, { type: 'end' }>;
 
const SEND_INTERVAL_MS = 50;        // 20 position updates per second
const SMOOTHING_MS = 60;            // a ghost catches up with the last known position in ~60 ms
const MAX_EXTRAPOLATION_MS = 120;   // keep moving with the last velocity while waiting for the next update
const SNAP_DISTANCE = 250;          // farther than this (respawn after a death): teleport instead of gliding
 
// One entry per opponent (max 2): ghost tint and name color
const GHOST_COLORS = [0xff9f43, 0x48a9ff];
const LABEL_COLORS = ['#ffd9a8', '#b8dcff'];
 
export type OnlineRaceOptions = {
    net: OnlineClient;
    opponents: OpponentInfo[];      // 1 or 2 opponents
    startX: number;
    startY: number;
    width: number;
    height: number;
    fontFamily: string;
    formatTime: (ms: number) => string;
    onGo: () => void;               // the countdown is over: the scene unfreezes the player
    onResultSaved: () => void;      // the server saved the result: refresh the profile
};
 
// One opponent's ghost
type Ghost = {
    info: OpponentInfo;
    rect: Phaser.GameObjects.Rectangle;
    animator: PlayerAnimator;
    label: Phaser.GameObjects.Text;
    target: PositionUpdate | null;
    sinceTarget: number;
};
 
// Everything online-specific that happens INSIDE the Phaser scene:
// the opponents' ghosts, sending my position, the 3-2-1 countdown, the end-of-match overlay.
// The scene only has to: call update() every frame, freeze the player while !canMove,
// and call reportFinish() when the player crosses the line.
export default class OnlineRace
{
    // false during the countdown and once the match is over: the scene freezes the player
    canMove = false;
 
    private readonly scene: Phaser.Scene;
    private readonly opts: OnlineRaceOptions;
    private readonly ghosts = new Map<number, Ghost>();   // key = opponent id
    private readonly cleanup: Array<() => void> = [];
    private readonly overlay: Phaser.GameObjects.Text[] = [];
 
    private over = false;
    private banner?: Phaser.GameObjects.Text;
    private sinceSend = 0;
 
    constructor(scene: Phaser.Scene, opts: OnlineRaceOptions)
    {
        this.scene = scene;
        this.opts = opts;
 
        scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
        scene.events.once(Phaser.Scenes.Events.DESTROY, () => this.destroy());
 
        // The opponents' ghosts: no physics, they never collide with the player (nor block them)
        opts.opponents.forEach((info, index) => this.createGhost(info, index));
 
        this.cleanup.push(
            opts.net.onMessage((msg) => this.handle(msg)),
            opts.net.onClose(() => this.handleConnectionLost())
        );
 
        // The match may already be over / the socket dead (it took a moment to build the scene)
        if (opts.net.lastEnd)
        {
            this.handleEnd(opts.net.lastEnd);
        }
        else if (opts.net.isOpen && opts.net.goAt !== null)
        {
            // The countdown arrived before this instance was created
            this.startCountdown(Math.max(0, opts.net.goAt - performance.now()));
        }
        else if (!opts.net.isOpen)
        {
            this.handleConnectionLost();
        }
        else
        {
            console.log('[ONLINE RACE] Map loaded');
            console.log('[ONLINE RACE] Socket open:', this.opts.net.isOpen);
 
            this.opts.net.send({ type: 'ready' });
            this.showBanner('Waiting for the opponents...');
        }
    }
 
    // Called every frame by the scene. `getLocal` is only evaluated when a message is actually sent.
    update(delta: number, getLocal: () => PositionUpdate)
    {
        this.sinceSend += delta;
        if (this.canMove && this.sinceSend >= SEND_INTERVAL_MS)
        {
            this.sinceSend = 0;
            this.opts.net.send({ type: 'pos', ...getLocal() });
        }
 
        this.ghosts.forEach((ghost) => this.moveGhost(ghost, delta));
    }
 
    // The local player crossed the line. The server decides who got there first (its own clock).
    reportFinish()
    {
        this.opts.net.send({ type: 'finish' });
    }
 
    destroy()
    {
        this.cleanup.forEach((fn) => fn());
        this.cleanup.length = 0;
        this.ghosts.forEach((ghost) => this.destroyGhost(ghost));
        this.ghosts.clear();
        this.overlay.forEach((text) => text.destroy());
    }
 
    /* ---------------------------------------------------------------------- */
    /*  Ghosts                                                                */
    /* ---------------------------------------------------------------------- */
 
    private createGhost(info: OpponentInfo, index: number)
    {
        const { startX, startY, width, height, fontFamily } = this.opts;
        const color = GHOST_COLORS[index % GHOST_COLORS.length];
 
        const rect = this.scene.add.rectangle(startX, startY, width, height, color, 0)
            .setDepth(5 + index * 0.1)
            .setVisible(false);
 
        const ghost: Ghost = {
            info,
            rect,
            animator: undefined as unknown as PlayerAnimator,   // assigned just below (needs `ghost` in its closure)
            label: this.scene.add.text(startX, startY, info.username, {
                fontSize: '10px',
                fontFamily,
                color: LABEL_COLORS[index % LABEL_COLORS.length],
                stroke: '#171923',
                strokeThickness: 3
            }).setOrigin(0.5, 1).setDepth(6 + index * 0.1).setVisible(false),
            target: null,
            sinceTarget: 0
        };
 
        ghost.animator = new PlayerAnimator(this.scene, rect, () => this.ghostState(ghost), undefined, true);
        void ghost.animator.useSkinOf(info.id);
 
        this.ghosts.set(info.id, ghost);
    }
 
    private destroyGhost(ghost: Ghost)
    {
        ghost.animator.destroy();
        ghost.rect.destroy();
        ghost.label.destroy();
    }
 
    private ghostState(ghost: Ghost): PlayerState
    {
        const t = ghost.target;
        return {
            onFloor: t?.onFloor ?? true,
            velocityX: t?.vx ?? 0,
            velocityY: t?.vy ?? 0,
            facing: t?.facing ?? 1,
            isDashing: t?.dashing ?? false,
            isFastFalling: false,      // not in the protocol
            isGliding: t?.gliding ?? false,
            hasDoubleJump: true,       // not in the protocol
            hasFinished: false
        };
    }
 
    // Ghost smoothing: move toward the last received position, extrapolated with its velocity
    private moveGhost(ghost: Ghost, delta: number)
    {
        if (!ghost.target)
        {
            return;
        }
 
        ghost.sinceTarget += delta;
        const ahead = Math.min(ghost.sinceTarget, MAX_EXTRAPOLATION_MS) / 1000;
        const tx = ghost.target.x + ghost.target.vx * ahead;
        const ty = ghost.target.y + ghost.target.vy * ahead;
        const { rect } = ghost;
 
        if (!rect.visible || Phaser.Math.Distance.Between(rect.x, rect.y, tx, ty) > SNAP_DISTANCE)
        {
            rect.setPosition(tx, ty);
        }
        else
        {
            // Frame-rate independent exponential smoothing
            const k = 1 - Math.exp(-delta / SMOOTHING_MS);
            rect.setPosition(
                Phaser.Math.Linear(rect.x, tx, k),
                Phaser.Math.Linear(rect.y, ty, k)
            );
        }
 
        rect.setVisible(true);
        ghost.label.setVisible(true).setPosition(
            rect.x,
            rect.y + this.opts.height / 2 - ghost.animator.displayHeight - 4
        );
    }
 
    /* ---------------------------------------------------------------------- */
 
    private handle(msg: ServerMessage)
    {
        switch (msg.type)
        {
            case 'countdown':
                console.log('[ONLINE RACE] Countdown received:', msg.ms);
                this.startCountdown(msg.ms);
                break;
            case 'opponent_pos': {
                const ghost = this.ghosts.get(msg.id);
                if (ghost)
                {
                    ghost.target = msg;
                    ghost.sinceTarget = 0;
                }
                break;
            }
            case 'opponent_disconnected': {
                const ghost = this.ghosts.get(msg.id);
                if (ghost)
                {
                    this.ghosts.delete(msg.id);
                    this.destroyGhost(ghost);
                    if (!this.over)
                    {
                        this.showToast(`${ghost.info.username} left the race`);
                    }
                }
                break;
            }
            case 'end':
                this.handleEnd(msg);
                break;
            case 'error':
                console.warn('Online error:', msg.message);
                break;
        }
    }
 
    /* ---------------------------------------------------------------------- */
    /*  HUD                                                                   */
    /* ---------------------------------------------------------------------- */
 
    private hudText(y: number, text: string, color: string, size: number): Phaser.GameObjects.Text
    {
        const t = this.scene.add.text(this.scene.cameras.main.width / 2, y, text, {
            fontSize: `${size}px`,
            fontFamily: this.opts.fontFamily,
            color,
            stroke: '#171923',
            strokeThickness: 5,
            align: 'center'
        }).setOrigin(0.5).setScrollFactor(0).setDepth(1500);
        this.overlay.push(t);
        return t;
    }
 
    // Short message that disappears by itself ("X left the race")
    private showToast(text: string)
    {
        const toast = this.hudText(110, text, '#ffd166', 12);
        this.scene.time.delayedCall(2500, () => toast.destroy());
    }
 
    // "Waiting for the opponents..." (removed when the countdown starts or the match ends)
    private showBanner(text: string)
    {
        this.banner = this.hudText(this.scene.cameras.main.height / 2, text, '#ffffff', 16);
    }
 
    private startCountdown(ms: number)
    {
        this.banner?.destroy();
        this.banner = undefined;
 
        const text = this.hudText(this.scene.cameras.main.height / 2 - 40, '', '#ffffff', 64);
        const startedAt = this.scene.time.now;
 
        const tick = this.scene.time.addEvent({
            delay: 16,
            loop: true,
            callback: () => {
                const remaining = ms - (this.scene.time.now - startedAt);
                if (remaining > 0)
                {
                    text.setText(String(Math.ceil(remaining / 1000)));
                    return;
                }
 
                tick.remove();
                text.setText('GO !').setColor('#55ff88');
                if (!this.over)
                {
                    this.canMove = true;
                    this.opts.onGo();
                }
                this.scene.time.delayedCall(700, () => text.destroy());
            }
        });
    }
 
    private handleConnectionLost()
    {
        if (this.over)
        {
            return;
        }
        this.over = true;
        this.canMove = false;
        this.banner?.destroy();
        this.hudText(200, 'CONNECTION LOST', '#ff6b6b', 28);
    }
 
    private handleEnd(msg: EndMessage)
    {
        if (this.over)
        {
            return;
        }
        this.over = true;
        this.canMove = false;
        this.banner?.destroy();
 
        const { formatTime, opponents } = this.opts;
        let title: string;
        let color: string;
        const lines: string[] = [];
 
        switch (msg.reason)
        {
            case 'finished': {
                title = msg.youWon ? 'VICTORY !' : 'DEFEAT';
                color = msg.youWon ? '#55ff88' : '#ff6b6b';
                if (msg.timeMs !== null)
                {
                    const winner = opponents.find((o) => o.id === msg.winnerId);
                    const who = msg.youWon ? 'Your time' : `${winner?.username ?? 'Winner'}'s time`;
                    lines.push(`${who}: ${formatTime(msg.timeMs)}`);
                }
                lines.push(`+${msg.xpGained} XP   +${msg.moneyGained} $`);
                break;
            }
            case 'opponent_left':
                title = opponents.length > 1 ? 'OPPONENTS LEFT' : 'OPPONENT LEFT';
                color = '#ffd166';
                lines.push(msg.winnerId !== null ? 'You win by forfeit (no rewards)' : 'Match canceled');
                break;
            case 'timeout':
                title = 'TIME OUT';
                color = '#ffd166';
                lines.push('Nobody finished in time');
                break;
            default:
                title = 'MATCH CANCELED';
                color = '#ffd166';
        }
 
        for (const achievement of msg.newAchievements)
        {
            lines.push(`Achievement unlocked: ${achievement.name}`);
        }
 
        if (msg.saved)
        {
            this.opts.onResultSaved();
        }
        else
        {
            lines.push('Could not save the result');
        }
 
        this.hudText(200, title, color, 36);
        lines.forEach((line, i) => this.hudText(250 + i * 30, line, '#ffffff', 14));
    }
}
 