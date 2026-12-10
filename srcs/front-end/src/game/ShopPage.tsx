import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
import './ShopPage.css';
import type { PlayerSession } from './PlayerSession';

interface ShopItem {
  id: number;
  name: string;
  type: string;
  price: number;
  asset_path: string;
}

function isShopItemList(value: unknown): value is ShopItem[] {
  return Array.isArray(value) && value.every((item) =>
    typeof item === 'object'
    && item !== null
    && 'id' in item
    && typeof item.id === 'number'
    && 'name' in item
    && typeof item.name === 'string'
    && 'type' in item
    && typeof item.type === 'string'
    && 'price' in item
    && typeof item.price === 'number'
    && 'asset_path' in item
    && typeof item.asset_path === 'string'
  );
}

interface PurchaseResult {
  id: number;
  price: number;
  money_left: number;
}

function isPurchaseResult(value: unknown): value is PurchaseResult {
  return typeof value === 'object'
    && value !== null
    && 'id' in value
    && typeof value.id === 'number'
    && 'price' in value
    && typeof value.price === 'number'
    && 'money_left' in value
    && typeof value.money_left === 'number';
}

interface ShopPageProps {
  player: PlayerSession;
  onPurchase: () => void;
}

function ShopPage({ player, onPurchase }: ShopPageProps) {
  const [items, setItems] = useState<ShopItem[]>([]);
  const [ownedItemIds, setOwnedItemIds] = useState<Set<number>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [buyingItemId, setBuyingItemId] = useState<number | null>(null);
  const [purchaseNotice, setPurchaseNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadShopItems() {
      try {
        const [shopResponse, inventoryResponse] = await Promise.all([
          apiFetch('/api/shop', { signal: controller.signal }),
          apiFetch(`/api/players/${player.id}/inventory`, { signal: controller.signal }),
        ]);

        if (!shopResponse.ok) {
          throw new Error(`Could not load shop items (HTTP ${shopResponse.status}).`);
        }
        if (!inventoryResponse.ok) {
          throw new Error(`Could not load your inventory (HTTP ${inventoryResponse.status}).`);
        }

        const [shopResult, inventoryResult]: [unknown, unknown] = await Promise.all([
          shopResponse.json(),
          inventoryResponse.json(),
        ]);
        if (!isShopItemList(shopResult) || !isShopItemList(inventoryResult)) {
          throw new Error('The server returned shop items in an unexpected format.');
        }

        setItems(shopResult.filter((item) => item.type === 'SKIN'));
        setOwnedItemIds(new Set(inventoryResult.map((item) => item.id)));
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : 'Could not load shop items.');
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void loadShopItems();
    return () => controller.abort();
  }, [player.id]);

  async function purchaseItem(item: ShopItem) {
    setBuyingItemId(item.id);
    setPurchaseNotice(null);

    try {
      const response = await apiFetch(`/api/players/${player.id}/inventory`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemID: item.id }),
      });

      if (response.status === 400) {
        throw new Error('You do not have enough coins to buy this item.');
      }
      if (response.status === 409) {
        setOwnedItemIds((current) => new Set(current).add(item.id));
        setPurchaseNotice({ type: 'error', message: 'You already own this item.' });
        return;
      }
      if (!response.ok) {
        throw new Error(`Could not purchase item (HTTP ${response.status}).`);
      }

      const result: unknown = await response.json();
      if (!isPurchaseResult(result) || result.id !== item.id) {
        throw new Error('The server returned an unexpected purchase result.');
      }

      setOwnedItemIds((current) => new Set(current).add(item.id));
      setPurchaseNotice({ type: 'success', message: `${item.name} purchased successfully.` });
      onPurchase();
    } catch (purchaseError) {
      setPurchaseNotice({
        type: 'error',
        message: purchaseError instanceof Error ? purchaseError.message : 'Could not purchase item.',
      });
    } finally {
      setBuyingItemId(null);
    }
  }

  return (
    <div className="shop">
      <h1 className="shop-title">Shop</h1>
      {isLoading && <p role="status">Loading skins...</p>}
      {error && <p role="alert">{error}</p>}
      {purchaseNotice && (
        <p className={`shop-purchase-notice shop-purchase-notice--${purchaseNotice.type}`} role={purchaseNotice.type === 'error' ? 'alert' : 'status'}>
          {purchaseNotice.message}
        </p>
      )}
      {!isLoading && !error && items.length === 0 && <p>No skins available.</p>}
      {!isLoading && !error && items.length > 0 && (
        <div className="costume-list">
          {items.map((item) => (
            <div key={item.id} className="costume-card">
              <h3 className="costume-card__name">{item.name}</h3>
              <div className="costume-card__image-container">
                <img src={item.asset_path} alt={item.name} className="costume-card__image" />
                <div className="costume-card__overlay">
                  <p className="costume-card__price">${item.price.toFixed(2)}</p>
                  <button
                    className="costume-card__buy-button"
                    disabled={ownedItemIds.has(item.id) || buyingItemId !== null}
                    onClick={() => void purchaseItem(item)}
                  >
                    {ownedItemIds.has(item.id)
                      ? 'Owned'
                      : buyingItemId === item.id ? 'Buying...' : 'Buy'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default ShopPage;