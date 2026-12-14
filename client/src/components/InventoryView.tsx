import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Pencil, Plus, Search, X } from 'lucide-react';
import { ApiError, api, formatRupees } from '../api';
import type { Item } from '../types';

interface InventoryViewProps {
  items: Item[];
  onInventoryChanged: () => Promise<void>;
}

export function InventoryView({ items, onInventoryChanged }: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('');
  const [savingNew, setSavingNew] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editCostPrice, setEditCostPrice] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editStock, setEditStock] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.name.toLowerCase().includes(q));
  }, [items, search]);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedCostPrice = costPrice.trim() === '' ? 0 : Number(costPrice);
    const parsedPrice = Number(price);
    const parsedStock = Number(stock);

    if (!name.trim()) {
      setFormError('Item name is required.');
      return;
    }
    if (!Number.isFinite(parsedCostPrice) || parsedCostPrice < 0) {
      setFormError('Enter a valid non-negative buy price.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setFormError('Enter a valid non-negative sell price.');
      return;
    }
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      setFormError('Stock quantity must be a whole number (0 or more).');
      return;
    }

    setSavingNew(true);
    try {
      await api.createItem({
        name: name.trim(),
        costPrice: parsedCostPrice,
        price: parsedPrice,
        stock: parsedStock,
      });
      setName('');
      setCostPrice('');
      setPrice('');
      setStock('');
      await onInventoryChanged();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to add item.');
    } finally {
      setSavingNew(false);
    }
  };

  const startEdit = (item: Item) => {
    setEditError(null);
    setEditingId(item.id);
    setEditName(item.name);
    setEditCostPrice(String(item.costPrice));
    setEditPrice(String(item.price));
    setEditStock(String(item.stock));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditError(null);
  };

  const saveEdit = async (id: string) => {
    setEditError(null);
    const parsedCostPrice = editCostPrice.trim() === '' ? 0 : Number(editCostPrice);
    const parsedPrice = Number(editPrice);
    const parsedStock = Number(editStock);

    if (!editName.trim()) {
      setEditError('Item name cannot be empty.');
      return;
    }
    if (!Number.isFinite(parsedCostPrice) || parsedCostPrice < 0) {
      setEditError('Buy price must be 0 or higher.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setEditError('Sell price must be 0 or higher.');
      return;
    }
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      setEditError('Stock must be a whole number (0 or higher).');
      return;
    }

    setSavingEdit(true);
    try {
      await api.updateItem(id, {
        name: editName.trim(),
        costPrice: parsedCostPrice,
        price: parsedPrice,
        stock: parsedStock,
      });
      setEditingId(null);
      await onInventoryChanged();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Failed to update item.');
    } finally {
      setSavingEdit(false);
    }
  };

  const quickRestock = async (item: Item, delta: number) => {
    setEditError(null);
    try {
      await api.updateItem(item.id, { stock: item.stock + delta });
      await onInventoryChanged();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Failed to restock item.');
    }
  };

  const stockBadgeClass = (qty: number) => {
    if (qty === 0) return 'badge badge-out';
    if (qty <= 5) return 'badge badge-low';
    return 'badge badge-ok';
  };

  return (
    <div>
      <header className="section-head">
        <h2 className="section-title">Stock &amp; Item Catalog</h2>
        <p className="section-subtitle">
          Set wholesale buy price and counter sell price to track retailer profit margins
          alongside shelf stock.
        </p>
      </header>

      <section className="panel js-stagger-card" aria-label="Add new item">
        <div className="panel-header">
          <h3 className="panel-title">Add Item</h3>
        </div>

        {formError && (
          <div className="alert alert-danger" role="alert">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{formError}</span>
          </div>
        )}

        <form className="add-item-form" onSubmit={handleAddItem}>
          <div>
            <label className="field-label" htmlFor="new-item-name">
              Item Name
            </label>
            <input
              id="new-item-name"
              type="text"
              className="field-input"
              placeholder="e.g. Britannia Marie Gold"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="field-label" htmlFor="new-item-cost">
              Buy Price (₹)
            </label>
            <input
              id="new-item-cost"
              type="number"
              step="0.01"
              min="0"
              className="field-input mono"
              placeholder="0.00"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
            />
          </div>

          <div>
            <label className="field-label" htmlFor="new-item-price">
              Sell Price (₹)
            </label>
            <input
              id="new-item-price"
              type="number"
              step="0.01"
              min="0"
              className="field-input mono"
              placeholder="0.00"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="field-label" htmlFor="new-item-stock">
              Stock Qty
            </label>
            <input
              id="new-item-stock"
              type="number"
              step="1"
              min="0"
              className="field-input mono"
              placeholder="0"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={savingNew}>
            <Plus size={16} />
            {savingNew ? 'Adding...' : 'Add Item'}
          </button>
        </form>
      </section>

      <section
        className="panel js-stagger-card"
        style={{ marginTop: 20 }}
        aria-label="Inventory items list"
      >
        <div className="panel-header">
          <h3 className="panel-title">All Items</h3>
          <span className="mono">{filteredItems.length} listed</span>
        </div>

        <div className="input-wrap">
          <Search size={16} className="input-icon" aria-hidden="true" />
          <input
            type="search"
            className="field-input has-icon"
            placeholder="Filter inventory..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Filter inventory items"
          />
        </div>

        {editError && (
          <div className="alert alert-danger" style={{ marginTop: 12 }} role="alert">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{editError}</span>
          </div>
        )}

        {filteredItems.length === 0 ? (
          <div className="empty-state" style={{ marginTop: 14 }}>
            No items found. Add your first shop item above.
          </div>
        ) : (
          <div className="inventory-list">
            {filteredItems.map((item) => {
              const isEditing = editingId === item.id;

              return (
                <div key={item.id} className="inventory-row">
                  {isEditing ? (
                    <div className="edit-inline-grid">
                      <div>
                        <label className="field-label" htmlFor={`edit-name-${item.id}`}>
                          Name
                        </label>
                        <input
                          id={`edit-name-${item.id}`}
                          type="text"
                          className="field-input"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="field-label" htmlFor={`edit-cost-${item.id}`}>
                          Buy (₹)
                        </label>
                        <input
                          id={`edit-cost-${item.id}`}
                          type="number"
                          step="0.01"
                          min="0"
                          className="field-input mono"
                          value={editCostPrice}
                          onChange={(e) => setEditCostPrice(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="field-label" htmlFor={`edit-price-${item.id}`}>
                          Sell (₹)
                        </label>
                        <input
                          id={`edit-price-${item.id}`}
                          type="number"
                          step="0.01"
                          min="0"
                          className="field-input mono"
                          value={editPrice}
                          onChange={(e) => setEditPrice(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="field-label" htmlFor={`edit-stock-${item.id}`}>
                          Stock
                        </label>
                        <input
                          id={`edit-stock-${item.id}`}
                          type="number"
                          step="1"
                          min="0"
                          className="field-input mono"
                          value={editStock}
                          onChange={(e) => setEditStock(e.target.value)}
                        />
                      </div>
                      <div className="inventory-actions">
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => saveEdit(item.id)}
                          disabled={savingEdit}
                        >
                          <Check size={15} />
                          Save
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={cancelEdit}
                        >
                          <X size={15} />
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div style={{ minWidth: 0 }}>
                        <div className="catalog-name">{item.name}</div>
                        <div className="mono inventory-submeta">
                          Buy {formatRupees(item.costPrice)} · Sell {formatRupees(item.price)}
                        </div>
                      </div>
                      <div>
                        <span
                          className={`badge ${
                            item.margin < 0
                              ? 'badge-out'
                              : item.margin === 0
                                ? 'badge-low'
                                : 'badge-ok'
                          }`}
                        >
                          {item.margin >= 0 ? '+' : ''}
                          {formatRupees(item.margin)} ({item.marginPercent}%)
                        </span>
                      </div>
                      <div>
                        <span className={stockBadgeClass(item.stock)}>
                          {item.stock === 0 ? 'Out of stock' : `${item.stock} in stock`}
                        </span>
                      </div>
                      <div className="inventory-actions">
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => quickRestock(item, 5)}
                          title="Add 5 units to stock"
                        >
                          +5
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => startEdit(item)}
                        >
                          <Pencil size={14} />
                          Edit
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
