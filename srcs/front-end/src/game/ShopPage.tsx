import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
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
    <div className="flex w-full flex-col items-center gap-12 pb-20 text-white">
      <h1 className="mb-4 text-[2rem]">Shop</h1>
      {isLoading && <p role="status">Loading skins...</p>}
      {error && <p role="alert">{error}</p>}
      {purchaseNotice && (
        <p
          className={`m-0 text-center ${purchaseNotice.type === 'success' ? 'text-[#3D804D]' : 'text-[#ff8080]'}`}
          role={purchaseNotice.type === 'error' ? 'alert' : 'status'}
        >
          {purchaseNotice.message}
        </p>
      )}
      {!isLoading && !error && items.length === 0 && <p>No skins available.</p>}
      {!isLoading && !error && items.length > 0 && (
        <div className="grid w-[calc(100%-2rem)] max-w-[960px] grid-cols-2 gap-4 max-[640px]:grid-cols-1">
          {items.map((item) => (
            <div key={item.id} className="flex min-w-0 flex-col items-start gap-3 rounded-lg bg-[#39216b] p-4">
              <h3 className="mb-3">{item.name}</h3>
              <div className="grid w-full grid-cols-[minmax(32px,20%)_minmax(0,1fr)] items-start gap-4">
                <img
                  src={item.asset_path}
                  alt={item.name}
                  className="aspect-square w-full object-cover object-left"
                />
                <div className="flex flex-col gap-2 pl-8">
                  <p className="self-end text-base font-bold text-[#ffb940]">${item.price.toFixed(2)}</p>
                  <button
                    className="[font-family:inherit] self-end rounded border-0 bg-[#319490] px-4 py-2 text-[0.8rem] text-white cursor-pointer hover:bg-[#3D804D] active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-60"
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