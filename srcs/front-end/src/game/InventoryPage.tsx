import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
import type { PlayerSession } from './PlayerSession';
import './InventoryPage.css';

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
    <section className="inventory-page" aria-labelledby="inventory-title">
      <h1 id="inventory-title">Inventory</h1>
      {isLoading && <p role="status">Loading inventory...</p>}
      {error && <p role="alert">{error}</p>}
      {!isLoading && !error && items.length === 0 && <p>Your inventory is empty.</p>}
      {!isLoading && !error && items.length > 0 && (
        <div className="inventory-list">
          {items.map((item) => (
            <article className="inventory-card" key={item.id}>
              {item.type === 'ANIMATION'
                ? <div className="inventory-card__placeholder">{item.type}</div>
                : <img className="inventory-card__image" src={item.asset_path} alt={item.name} />}
              <div className="inventory-card__details">
                <h2 className="inventory-card__name">{item.name}</h2>
                <span className="inventory-card__type">{item.type}</span>
                <span className="inventory-card__owned">Owned</span>
                {item.type === 'SKIN' && (
                  <button
                    className="inventory-card__equip"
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
