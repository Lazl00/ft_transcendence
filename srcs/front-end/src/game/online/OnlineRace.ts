import Phaser from 'phaser';
import type OnlineClient from './OnlineClient';
import type { OpponentInfo, PositionUpdate, ServerMessage } from './protocol';
import PlayerAnimator from '../PlayerAnimator';
import type { PlayerState } from '../PlayerAnimator';

type EndMessage = Extract<ServerMessage, { type: 'end' }>;

const SEND_INTERVAL_MS = 50;        // 20 position updates per second
const SMOOTHING_MS = 60;            // the opponent's ghost catches up with the last known position in ~60 ms
const MAX_EXTRAPOLATION_MS = 120;   // keep moving with the last velocity while waiting for the next update
const SNAP_DISTANCE = 250;          // farther than this (respawn after a death): teleport instead of gliding
const GHOST_COLOR = 0xff9f43;

export type OnlineRaceOptions = {
    net: OnlineClient;
    opponent: OpponentInfo;
    startX: number;
    startY: number;
    width: number;
    height: number;
    fontFamily: string;
    formatTime: (ms: number) => string;
    onGo: () => void;               // the countdown is over: the scene unfreezes the player
    onResultSaved: () => void;      // the server saved the result: refresh the profile
};

// Everything online-specific that happens INSIDE the Phaser scene:
// the opponent's ghost, sending my position, the 3-2-1 countdown, the end-of-match overlay.
// The scene only has to: call update() every frame, freeze the player while !canMove,
// and call reportFinish() when the player crosses the line.
export default class OnlineRace
{
    // false during the countdown and once the match is over: the scene freezes the player
    canMove = false;

    private readonly ghostAnimator: PlayerAnimator;
    private readonly scene: Phaser.Scene;
    private readonly opts: OnlineRaceOptions;
    private readonly ghost: Phaser.GameObjects.Rectangle;
    private readonly label: Phaser.GameObjects.Text;
    private readonly cleanup: Array<() => void> = [];
    private readonly overlay: Phaser.GameObjects.Text[] = [];

    private over = false;
    private banner?: Phaser.GameObjects.Text;
    private target: PositionUpdate | null = null;
    private sinceTarget = 0;
    private sinceSend = 0;

    constructor(scene: Phaser.Scene, opts: OnlineRaceOptions)
    {
        this.scene = scene;
        this.opts = opts;

        scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
        scene.events.once(Phaser.Scenes.Events.DESTROY, () => this.destroy());
        // The opponent's ghost: no physics, it never collides with the player (nor blocks them)
        this.ghost = scene.add.rectangle(opts.startX, opts.startY, opts.width, opts.height, GHOST_COLOR, 0)
            .setDepth(5)
            .setVisible(false);

        this.ghostAnimator = new PlayerAnimator(scene, this.ghost, () => this.ghostState(), undefined, true);
        void this.ghostAnimator.useSkinOf(opts.opponent.id);

        this.label = scene.add.text(opts.startX, opts.startY, opts.opponent.username, {
            fontSize: '10px',
            fontFamily: opts.fontFamily,
            color: '#ffd9a8',
            stroke: '#171923',
            strokeThickness: 3
        }).setOrigin(0.5, 1).setDepth(6).setVisible(false);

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
            // Le décompte est arrivé avant la création de cette instance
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
            this.showBanner('Waiting for the opponent...');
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

        this.moveGhost(delta);
    }

    private ghostState(): PlayerState
    {
        const t = this.target;
        return {
            onFloor: t?.onFloor ?? true,
            velocityX: t?.vx ?? 0,
            velocityY: t?.vy ?? 0,
            facing: t?.facing ?? 1,
            isDashing: t?.dashing ?? false,
            isFastFalling: false,      // pas dans le protocole
            isGliding: t?.gliding ?? false,
            hasDoubleJump: true,       // pas dans le protocole
            hasFinished: false
        };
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
        this.ghostAnimator.destroy();
        this.ghost.destroy();
        this.label.destroy();
        this.overlay.forEach((text) => text.destroy());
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
            case 'opponent_pos':
                this.target = msg;
                this.sinceTarget = 0;
                break;
            case 'end':
                this.handleEnd(msg);
                break;
            case 'error':
                console.warn('Online error:', msg.message);
                break;
        }
    }

    // Ghost smoothing: move toward the last received position, extrapolated with its velocity
    private moveGhost(delta: number)
    {
        if (!this.target)
        {
            return;
        }

        this.sinceTarget += delta;
        const ahead = Math.min(this.sinceTarget, MAX_EXTRAPOLATION_MS) / 1000;
        const tx = this.target.x + this.target.vx * ahead;
        const ty = this.target.y + this.target.vy * ahead;

        if (!this.ghost.visible || Phaser.Math.Distance.Between(this.ghost.x, this.ghost.y, tx, ty) > SNAP_DISTANCE)
        {
            this.ghost.setPosition(tx, ty);
        }
        else
        {
            // Frame-rate independent exponential smoothing
            const k = 1 - Math.exp(-delta / SMOOTHING_MS);
            this.ghost.setPosition(
                Phaser.Math.Linear(this.ghost.x, tx, k),
                Phaser.Math.Linear(this.ghost.y, ty, k)
            );
        }

        this.ghost.setVisible(true);
        this.label.setVisible(true).setPosition(
            this.ghost.x,
            this.ghost.y + this.opts.height / 2 - this.ghostAnimator.displayHeight - 4
        );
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

    // "Waiting for the opponent..." (removed when the countdown starts or the match ends)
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

        const { formatTime, opponent } = this.opts;
        let title: string;
        let color: string;
        const lines: string[] = [];

        switch (msg.reason)
        {
            case 'finished':
                title = msg.youWon ? 'VICTORY !' : 'DEFEAT';
                color = msg.youWon ? '#55ff88' : '#ff6b6b';
                if (msg.timeMs !== null)
                {
                    lines.push(`${msg.youWon ? 'Your time' : `${opponent.username}'s time`}: ${formatTime(msg.timeMs)}`);
                }
                lines.push(`+${msg.xpGained} XP   +${msg.moneyGained} $`);
                break;
            case 'opponent_left':
                title = 'OPPONENT LEFT';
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
