// app/products/inventory/alerts/page.js
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  XCircle,
  Search,
  Filter,
  RefreshCw,
  ArrowRight,
  Package,
  Check,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useProducts } from '@/hooks/useProducts';
import { useToast } from '@/app/contexts/ToastContext';
import ProductPageHeader from '@/app/components/Products/ProductPageHeader';
import ProductKpiSummary from '@/app/components/Products/ProductKpiSummary';

export default function InventoryAlertsPage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const { products, dbCategories, loading, error, refreshData, adjustStock } = useProducts();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('all');

  const [selectedProduct, setSelectedProduct] = useState(null);
  const [restockQty, setRestockQty] = useState(50);
  const [submittingModal, setSubmittingModal] = useState(false);
  const restockTriggerRef = useRef(null);
  const restockQuantityRef = useRef(null);
  const restockDialogRef = useRef(null);

  const openRestock = (product, event) => {
    restockTriggerRef.current = event.currentTarget;
    setSelectedProduct(product);
    setRestockQty(50);
  };

  const closeRestock = () => {
    setSelectedProduct(null);
    requestAnimationFrame(() => restockTriggerRef.current?.focus());
  };

  useEffect(() => {
    if (selectedProduct) restockQuantityRef.current?.focus();
  }, [selectedProduct]);

  const alertItems = useMemo(() => {
    return products.filter((p) => {
      const stock = Number(p.stock ?? 0);
      const minStock = Number(p.minStock ?? 10);
      return stock <= minStock;
    });
  }, [products]);

  const outOfStockCount = alertItems.filter((p) => Number(p.stock ?? 0) === 0).length;
  const lowStockCount = alertItems.filter((p) => Number(p.stock ?? 0) > 0).length;

  const filteredAlerts = useMemo(() => {
    return alertItems
      .filter((p) => {
        const stock = Number(p.stock ?? 0);
        const isOut = stock === 0;

        const matchesSearch =
          p.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.sku?.toLowerCase().includes(searchQuery.toLowerCase());

        const matchesType =
          filterType === 'all' ||
          (filterType === 'out-of-stock' && isOut) ||
          (filterType === 'low-stock' && !isOut);

        return matchesSearch && matchesType;
      })
      .sort((a, b) => Number(a.stock ?? 0) - Number(b.stock ?? 0));
  }, [alertItems, searchQuery, filterType]);

  const handleRestockSubmit = async (e) => {
    e.preventDefault();
    if (!selectedProduct) return;

    try {
      setSubmittingModal(true);
      const newStock = Number(selectedProduct.stock ?? 0) + Number(restockQty);
      await adjustStock(selectedProduct.id, newStock);
      closeRestock();
    } catch (err) {
      pushToast({ title: 'Stock update failed', subtitle: err.message || 'Unable to update product stock.' });
    } finally {
      setSubmittingModal(false);
    }
  };

  const quickRestock = async (product, quantity) => {
    try { await adjustStock(product.id, Number(product.stock || 0) + quantity); }
    catch (restockError) { pushToast({ title: 'Restock failed', subtitle: restockError.message || 'Unable to restock this product.' }); }
  };

  return (
    <div className="page-container mx-auto max-w-7xl space-y-6">
      <ProductPageHeader title="Low Stock & Reorder" description="Review SKUs at or below their reorder thresholds and restock in place." loading={loading} onRefresh={refreshData} products={filteredAlerts}/>
      <ProductKpiSummary products={products} categories={dbCategories} loading={loading}/>

      {error && (
        <div role="alert" className="card p-4 border-foreground bg-muted text-foreground text-sm">
          <strong>Database Error:</strong> {error}
        </div>
      )}

      <div className="card p-4 shadow-card border border-border flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            aria-label="Search low stock alerts"
            type="text"
            placeholder="Search alerts by product or SKU..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="input pl-9 w-full"
          />
        </div>
        <div className="relative">
          <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <select
            aria-label="Filter low stock alerts"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="input pl-9 pr-8 w-full sm:w-auto"
          >
            <option value="all">All Alerts</option>
            <option value="out-of-stock">Out of Stock Only</option>
            <option value="low-stock">Low Stock Only</option>
          </select>
        </div>
      </div>

      <div className="space-y-3">
        {loading ? (
          <div className="card p-12 text-center text-muted-foreground flex flex-col items-center border border-border">
            <RefreshCw className="animate-spin mb-3" size={24} />
            Checking stock levels...
          </div>
        ) : filteredAlerts.length === 0 ? (
          <div className="card p-12 text-center flex flex-col items-center border border-border">
            <div className="w-16 h-16 bg-muted border border-border rounded-full flex items-center justify-center mb-4">
              <Check className="text-foreground" size={28} />
            </div>
            <h3 className="text-lg font-medium text-foreground">All Good!</h3>
            <p className="text-muted-foreground mb-4 text-sm">
              All {products.length} products in your catalog are well-stocked above minimum thresholds.
            </p>
            <button
              onClick={() => router.push('/products/inventory/stock')}
              className="btn btn-outline text-xs"
            >
              Manage Stock Levels →
            </button>
          </div>
        ) : (
          filteredAlerts.map((product) => {
            const isOut = Number(product.stock ?? 0) === 0;
            return (
              <div
                key={product.id}
                className="card p-4 border-l-4 border-l-foreground shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-border"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-lg bg-muted border border-border flex items-center justify-center text-2xl flex-shrink-0">
                    {product.image}
                  </div>
                  <div>
                    <h4 className="font-semibold text-foreground">{product.name}</h4>
                    <p className="text-xs text-muted-foreground mb-1">
                      SKU: {product.sku} • Category: {product.category}
                    </p>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-foreground">
                        {product.stock} units left
                      </span>
                      <span className="text-xs text-muted-foreground">
                        (Min required: {product.minStock || 10})
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                  <button type="button" onClick={() => quickRestock(product, 10)} className="h-9 rounded-md border border-border px-3 text-xs font-medium text-foreground hover:bg-muted">+10</button>
                  <button type="button" onClick={() => quickRestock(product, 50)} className="h-9 rounded-md border border-border px-3 text-xs font-medium text-foreground hover:bg-muted">+50</button>
                  <button
                    onClick={(event) => openRestock(product, event)}
                    className="btn btn-primary bg-foreground text-background hover:bg-foreground/90 w-full sm:w-auto"
                  >
                    <Package size={14} className="mr-2" /> Quick Restock
                  </button>
                  <button
                    onClick={() => router.push('/products/inventory/stock')}
                    className="text-xs text-muted-foreground hover:text-foreground font-medium flex items-center"
                  >
                    View Stock Table <ArrowRight size={12} className="ml-1" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) closeRestock(); }}>
          <div ref={restockDialogRef} role="dialog" aria-modal="true" aria-labelledby="restock-dialog-title" onKeyDown={(event) => {
            if (event.key === 'Escape') { event.preventDefault(); closeRestock(); return; }
            if (event.key !== 'Tab') return;
            const focusable = restockDialogRef.current?.querySelectorAll('button:not([disabled]), input:not([disabled])');
            if (!focusable?.length) return;
            const first = focusable[0]; const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
          }} className="card w-full max-w-sm p-6 shadow-modal space-y-4 border border-border bg-background">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 id="restock-dialog-title" className="text-lg font-semibold text-foreground">Restock Item</h2>
              <button type="button" aria-label="Close restock dialog" onClick={closeRestock} className="btn btn-ghost h-8 w-8 p-0">
                <X size={16} />
              </button>
            </div>

            <div>
              <p className="font-medium text-foreground">{selectedProduct.name}</p>
              <p className="text-xs text-muted-foreground">
                Current Stock: {selectedProduct.stock} units
              </p>
            </div>

            <form onSubmit={handleRestockSubmit} className="space-y-4">
              <div>
                <label htmlFor="restock-quantity" className="label block mb-1.5 text-xs font-semibold uppercase">Units to Add</label>
                <input
                  id="restock-quantity"
                  ref={restockQuantityRef}
                  type="number"
                  min="1"
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="input w-full"
                />
              </div>
              <div className="p-3 bg-muted border border-border rounded-md text-sm">
                New Total Stock:{' '}
                <strong className="text-foreground underline">
                  {Number(selectedProduct.stock ?? 0) + Number(restockQty)}
                </strong>
              </div>
              <button type="submit" disabled={submittingModal} className="btn btn-primary bg-foreground text-background hover:bg-foreground/90 w-full">
                {submittingModal ? 'Restocking...' : 'Confirm Restock'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
