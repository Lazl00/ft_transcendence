import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
import type { PlayerSession } from './PlayerSession';

interface InventoryItem {
  id: number;
  name: string;
  type: 'SKIN' | 'ANIMATION' | 'EMOTE' | 'BANNER';
  price: number;
  asset_path: string;
  equipped: boolean;
}

function isInventoryItemList(value: unknown): value is InventoryItem[] {
  return Array.isArray(value) && value.every((item) =>
    typeof item === 'object'
    && item !== null
    && 'id' in item
    && typeof item.id === 'number'
    && 'name' in item
    && typeof item.name === 'string'
    && 'type' in item
    && (item.type === 'SKIN' || item.type === 'ANIMATION' || item.type === 'EMOTE' || item.type === 'BANNER')
    && 'price' in item
    && typeof item.price === 'number'
    && 'asset_path' in item
    && typeof item.asset_path === 'string'
    && 'equipped' in item
    && typeof item.equipped === 'boolean'
  );
}

interface InventoryPageProps {
  player: PlayerSession;
}

function InventoryPage({ player }: InventoryPageProps) {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [equippingItemId, setEquippingItemId] = useState<number | null>(null);
  const equipButtonClassName = `[font-family:'Press_Start_2P',_monospace] self-start border-0 bg-[#319490] px-3 py-[0.55rem] text-[0.65rem] text-[#182033] cursor-pointer enabled:hover:bg-[#3D804D] disabled:cursor-not-allowed disabled:bg-[#6b7280] disabled:text-[#e5e7eb]`;

  useEffect(() => {
    const controller = new AbortController();

    async function loadInventory() {
      try {
        const response = await apiFetch(`/api/players/${player.id}/inventory`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Could not load inventory (HTTP ${response.status}).`);
        }

        const result: unknown = await response.json();
        if (!isInventoryItemList(result)) {
          throw new Error('The server returned inventory in an unexpected format.');
        }

        setItems(result);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : 'Could not load inventory.');
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void loadInventory();
    return () => controller.abort();
  }, [player.id]);

  async function handleEquipSkin(item: InventoryItem) {
    setError(null);
    setEquippingItemId(item.id);

    try {
      const response = await apiFetch(`/api/players/${player.id}/skin`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemID: item.id }),
      });
      if (!response.ok) {
        throw new Error(`Could not equip skin (HTTP ${response.status}).`);
      }
      setItems((currentItems) => currentItems.map((currentItem) => ({
        ...currentItem,
        equipped: currentItem.id === item.id,
      })));
    } catch (equipError) {
      setError(equipError instanceof Error ? equipError.message : 'Could not equip skin.');
    } finally {
      setEquippingItemId(null);
    }
  }

  return (
    <section
      className="mx-auto flex w-[calc(100%-2rem)] max-w-[960px] flex-col items-center gap-6 pb-20 text-white font-['Press_Start_2P',_monospace]"
      aria-labelledby="inventory-title"
    >
      <h1 id="inventory-title" className="m-0 text-[2rem]">Inventory</h1>
      {isLoading && <p role="status">Loading inventory...</p>}
      {error && <p role="alert">{error}</p>}
      {!isLoading && !error && items.length === 0 && <p>Your inventory is empty.</p>}
      {!isLoading && !error && items.length > 0 && (
        <div className="grid w-full grid-cols-2 gap-4 max-[640px]:grid-cols-1">
          {items.map((item) => (
            <article className="flex min-w-0 items-center gap-4 rounded-lg bg-[#39216b] p-4" key={item.id}>
              {item.type === 'ANIMATION'
                ? (
                  <div className="flex aspect-square w-24 flex-none items-center justify-center bg-[#29344e] text-center text-[0.6rem]">
                    {item.type}
                  </div>
                )
                : (
                  <img
                    className="aspect-square w-24 flex-none object-cover object-left"
                    src={item.asset_path}
                    alt={item.name}
                  />
                )}
              <div className="flex min-w-0 flex-col gap-3 [overflow-wrap:anywhere]">
                <h2 className="m-0 text-center text-[0.9rem] tracking-[0] uppercase text-white">
                  {item.name}
                </h2>
                <span className="text-[0.65rem] text-[#b7bac8]">{item.type}</span>
                <span className="text-[0.7rem] text-[#7ee787]">Owned</span>
                {item.type === 'SKIN' && (
                  <button
                    className={equipButtonClassName}
                    type="button"
                    disabled={item.equipped || equippingItemId !== null}
                    onClick={() => void handleEquipSkin(item)}
                  >
                    {item.equipped ? 'Equipped' : equippingItemId === item.id ? 'Equipping...' : 'Equip'}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export default InventoryPage;
