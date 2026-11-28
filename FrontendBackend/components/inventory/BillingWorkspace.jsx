"use client";

import { useMemo, useState } from "react";
import { CalendarDays, Clock3, FileText, History, Minus, Plus, Search, ShoppingBag, Trash2, UserRound } from "lucide-react";

const money = (amount) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(amount) || 0);
const dayLabel = (value) => value ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value)) : "—";

export default function BillingWorkspace({ shopId, shops, products, batches, sales, salesData, salesError, salesLoading, salesFrom, salesTo, salesPage, setSalesFrom, setSalesTo, setSalesPage, onSaleComplete, onSelectSale }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [cart, setCart] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const activeShopId = shopId || shops.find((shop) => shop.active !== false)?._id || "";

  const stockByProduct = useMemo(() => {
    const now = Date.now();
    return batches.filter((batch) => batch.shopId === activeShopId && batch.active !== false && batch.expiryDate && new Date(batch.expiryDate).getTime() > now).sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime()).reduce((stock, batch) => {
      const available = Math.max(0, Number(batch.availableQty) || 0);
      if (!available) return stock;
      const current = stock[batch.productId] || { quantity: 0, unitPrice: 0 };
      stock[batch.productId] = { quantity: current.quantity + available, unitPrice: current.unitPrice || Number(batch.unitPrice) || 0 };
      return stock;
    }, {});
  }, [activeShopId, batches]);

  const availableProducts = useMemo(() => products.filter((product) => product.active !== false && stockByProduct[product._id]?.quantity > 0 && `${product.name} ${product.sku || ""} ${product.category || ""} ${product.brand || ""} ${product.flavor || ""} ${product.barcode || ""}`.toLowerCase().includes(search.toLowerCase())), [products, search, stockByProduct]);
  const cartItems = cart.map((item) => {
    const product = products.find((entry) => entry._id === item.productId);
    const stock = stockByProduct[item.productId] || { quantity: 0, unitPrice: 0 };
    const unitPrice = stock.unitPrice || Number(product?.unitPrice) || 0;
    return { ...item, product, stock, unitPrice, subtotal: unitPrice * item.quantity };
  }).filter((item) => item.product);
  const totalItems = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const total = cartItems.reduce((sum, item) => sum + item.subtotal, 0);

  function addProduct(productId) {
    setCart((current) => {
      const stock = stockByProduct[productId]?.quantity || 0;
      const found = current.find((item) => item.productId === productId);
      if (found) return current.map((item) => item.productId === productId ? { ...item, quantity: Math.min(stock, item.quantity + 1) } : item);
      return [...current, { productId, quantity: 1 }];
    });
  }

  function changeQuantity(productId, delta) {
    setCart((current) => current.flatMap((item) => {
      if (item.productId !== productId) return [item];
      const quantity = Math.min(stockByProduct[productId]?.quantity || 0, item.quantity + delta);
      return quantity > 0 ? [{ ...item, quantity }] : [];
    }));
  }

  async function createBill(event) {
    event.preventDefault();
    if (!activeShopId || !cartItems.length || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sale",
          shopId: activeShopId,
          items: cartItems.map(({ productId, quantity }) => ({ productId, quantity })),
          customerName,
          customerPhone,
          customerAddress,
          paymentMethod: "cash",
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The bill could not be created.");
      setCart([]);
      setCustomerName("");
      setCustomerPhone("");
      setCustomerAddress("");
      setHistoryOpen(false);
      await onSaleComplete();
      onSelectSale({ ...result.sale, shopName: shops.find((shop) => shop._id === activeShopId)?.name || "Store" });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="billing-workspace" aria-labelledby="billing-title">
    <div className="billing-heading">
      <div><h2 id="billing-title">Billing System</h2><p>Create bills and manage inventory sales</p></div>
      <button className="outline-button" type="button" onClick={() => setHistoryOpen((open) => !open)} aria-expanded={historyOpen} aria-controls="billing-history">
        <History size={15} /> {historyOpen ? "Create a bill" : "Billing History"}
      </button>
    </div>

    {historyOpen ? <section className="surface-card table-card billing-history" id="billing-history" aria-label="Billing history">
      <div className="table-toolbar"><div><h2>Billing History</h2><p>Previously completed bills for this store.</p></div><span className="record-count">{salesData?.total ?? 0} invoices</span></div>
      <div className="inventory-filters billing-date-filters"><label><CalendarDays size={14} /> From<input aria-label="Sales date from" type="date" value={salesFrom} onChange={(event) => { setSalesFrom(event.target.value); setSalesPage(1); }} /></label><label><CalendarDays size={14} /> To<input aria-label="Sales date to" type="date" value={salesTo} onChange={(event) => { setSalesTo(event.target.value); setSalesPage(1); }} /></label></div>
      {salesError && <p className="form-error" role="alert">{salesError.message}</p>}{salesLoading && <div className="loading-line" role="status">Loading bills…</div>}
      <div className="table-scroll"><table><thead><tr><th>INVOICE</th><th>DATE</th><th>CUSTOMER</th><th>SHOP</th><th>ITEMS</th><th>TOTAL</th><th></th></tr></thead><tbody>{sales.map((sale) => <tr key={sale._id}><td><strong>{sale.invoiceNumber}</strong></td><td>{dayLabel(sale.createdAt)}</td><td><strong>{sale.customerName || "Walk-in customer"}</strong><small>{sale.customerPhone || ""}</small></td><td>{sale.shopName}</td><td>{sale.items?.reduce((sum, item) => sum + Number(item.quantity || 0), 0) || sale.quantity || 1}</td><td>{money(sale.total)}</td><td><button className="row-action" type="button" onClick={() => onSelectSale(sale)}>View bill</button></td></tr>)}</tbody></table>{!sales.length && !salesLoading && <div className="billing-empty"><FileText size={22} /><strong>No bills in this date range</strong><span>Create a bill and it will be listed here.</span></div>}</div>
      {(salesData?.pageCount || 0) > 1 && <div className="pagination-controls"><button className="outline-button" type="button" disabled={salesPage <= 1} onClick={() => setSalesPage((page) => Math.max(1, page - 1))}>Previous</button><span>Page {salesData.page} of {salesData.pageCount}</span><button className="outline-button" type="button" disabled={salesPage >= salesData.pageCount} onClick={() => setSalesPage((page) => page + 1)}>Next</button></div>}
    </section> : <>
      <div className="billing-grid">
        <div className="billing-main-column">
          <section className="surface-card billing-card" aria-labelledby="customer-information-title">
            <div className="billing-card-heading"><UserRound size={17} /><h3 id="customer-information-title">Customer Information</h3></div>
            <div className="billing-customer-fields">
              <label>Phone Number <span aria-hidden="true">*</span><input autoComplete="tel" inputMode="tel" maxLength={40} required value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="Customer phone number" /></label>
              <label>Customer Name <span aria-hidden="true">*</span><input autoComplete="name" maxLength={120} required value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Customer name" /></label>
              <label className="billing-address-field">Address<textarea autoComplete="street-address" maxLength={500} rows={2} value={customerAddress} onChange={(event) => setCustomerAddress(event.target.value)} placeholder="Street, city, postal code (optional)" /></label>
            </div>
          </section>
          <section className="surface-card billing-card" aria-labelledby="select-products-title">
            <div className="billing-card-heading"><ShoppingBag size={17} /><h3 id="select-products-title">Select Products</h3></div>
            <label className="search-box billing-search"><Search size={16} /><input aria-label="Search available products" placeholder="Search products by name, SKU, category, or flavor…" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
            <div className="billing-product-list" aria-label="Available products">
              {availableProducts.map((product) => {
                const stock = stockByProduct[product._id];
                const inCart = cart.find((item) => item.productId === product._id)?.quantity || 0;
                return <article className="billing-product-row" key={product._id}>
                  <div className="billing-product-details"><strong>{product.name}</strong><small>{[product.sku, product.category, product.flavor].filter(Boolean).join(" · ") || "Available for sale"}</small><div><strong>{money(stock.unitPrice || product.unitPrice)}</strong><span className="billing-stock">{stock.quantity} in stock</span></div></div>
                  <button className="primary-button billing-add-button" type="button" onClick={() => addProduct(product._id)} disabled={inCart >= stock.quantity}><Plus size={15} />{inCart ? `Add (${inCart})` : "Add"}</button>
                </article>;
              })}
              {!availableProducts.length && <div className="billing-empty"><ShoppingBag size={22} /><strong>{search ? "No matching products" : "No available stock"}</strong><span>{search ? "Try another search term." : "Unexpired stock for this store will appear here."}</span></div>}
            </div>
          </section>
        </div>

        <aside className="surface-card billing-preview" aria-labelledby="bill-preview-title">
          <div className="billing-preview-heading"><h3 id="bill-preview-title">Bill Preview</h3><span>{activeShopId ? shops.find((shop) => shop._id === activeShopId)?.name : "Select a store"}</span></div>
          {cartItems.length ? <div className="billing-cart-list">{cartItems.map((item) => <div className="billing-cart-item" key={item.productId}><div><strong>{item.product.name}</strong><small>{money(item.unitPrice)} / unit</small></div><div className="billing-quantity-control" aria-label={`${item.product.name} quantity`}><button type="button" aria-label={`Decrease ${item.product.name} quantity`} onClick={() => changeQuantity(item.productId, -1)}><Minus size={13} /></button><span>{item.quantity}</span><button type="button" aria-label={`Increase ${item.product.name} quantity`} disabled={item.quantity >= item.stock.quantity} onClick={() => changeQuantity(item.productId, 1)}><Plus size={13} /></button><button className="billing-remove" type="button" aria-label={`Remove ${item.product.name}`} onClick={() => setCart((current) => current.filter((line) => line.productId !== item.productId))}><Trash2 size={13} /></button></div><strong className="billing-line-total">{money(item.subtotal)}</strong></div>)}</div> : <div className="billing-cart-empty"><ShoppingBag size={23} /><span>Add products to preview this bill.</span></div>}
          <div className="billing-totals"><div><span>Total items</span><strong>{totalItems}</strong></div><div className="billing-grand-total"><span>Grand total</span><strong>{money(total)}</strong></div></div>
          {error && <p className="form-error billing-submit-error" role="alert">{error}</p>}
          <button className="primary-button billing-submit" type="button" disabled={busy || !cartItems.length || !customerName.trim() || !customerPhone.trim() || !activeShopId} onClick={createBill}>{busy ? "Generating bill…" : <><FileText size={16} /> Generate Bill</>}</button>
          {!activeShopId && <p className="billing-shop-warning">Choose an active store before billing.</p>}
          <p className="billing-payment-note"><Clock3 size={13} /> Payment method: Cash</p>
        </aside>
      </div>
    </>}
  </section>;
}
