import { resolveApiAssetUrl } from '../../api/client';
import { formatGnf } from '../../utils/money';
import { formatViews } from '../../utils/format';

function StockLine({ product }) {
  if (!product.is_stockable) return <span className="text-xs text-muted">Service</span>;
  const stock = Number(product.current_stock || 0);
  const low = Number(product.low_stock_threshold || 0);
  const tone = stock <= 0 ? 'text-danger' : stock <= low ? 'text-warning-text' : 'text-muted';
  return <span className={`text-xs ${tone}`}>{stock <= 0 ? 'Rupture' : `Stock : ${stock}`}</span>;
}

function Price({ product }) {
  const promo = product.has_promo && Number(product.promotional_price) > 0;
  return (
    <div className="flex items-baseline gap-2 flex-wrap">
      <span className="text-sm font-bold text-emerald">
        {formatGnf(promo ? product.promotional_price : product.price)}
      </span>
      {promo ? <span className="text-xs text-muted line-through">{formatGnf(product.price)}</span> : null}
    </div>
  );
}

function Thumb({ product, className }) {
  const src = resolveApiAssetUrl(product.image_url);
  return src ? (
    <img src={src} alt="" loading="lazy" className={`object-cover bg-neutral-bg ${className}`} />
  ) : (
    <div className={`bg-neutral-bg flex items-center justify-center text-2xl text-muted ${className}`}>📦</div>
  );
}

export function ProductCard({ product, mode = 'grid', onClick }) {
  const inactive = product.is_active === false;
  const blocked = Boolean(product.is_blocked);

  if (mode === 'list') {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full flex items-center gap-3 bg-white border border-border rounded-2xl p-3 text-left hover:shadow-md transition cursor-pointer"
      >
        <Thumb product={product} className="size-16 rounded-xl flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-navy truncate">{product.name}</p>
          <p className="text-xs text-muted truncate">{product.category_name || 'Sans catégorie'}</p>
          <Price product={product} />
        </div>
        <div className="flex flex-col items-end gap-1">
          <StockLine product={product} />
          <span className="text-xs text-muted">👁 {formatViews(product.views_count)}</span>
          {blocked ? <span className="text-xs font-semibold text-danger">Retiré de KOUMI</span> : null}
          {inactive ? <span className="text-xs text-muted">Inactif</span> : null}
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full bg-white border border-border rounded-2xl overflow-hidden text-left hover:shadow-md transition cursor-pointer flex flex-col"
    >
      <div className="relative">
        <Thumb product={product} className="w-full aspect-square" />
        {blocked ? (
          <span className="absolute top-2 left-2 bg-danger text-white text-[11px] font-semibold px-2 py-0.5 rounded-full">
            Retiré de KOUMI
          </span>
        ) : inactive ? (
          <span className="absolute top-2 left-2 bg-navy/80 text-white text-[11px] font-semibold px-2 py-0.5 rounded-full">
            Inactif
          </span>
        ) : null}
        {product.shop_logo_url ? (
          <img
            src={resolveApiAssetUrl(product.shop_logo_url)}
            alt=""
            className="absolute bottom-2 right-2 size-7 rounded-full border-2 border-white object-cover bg-white"
          />
        ) : null}
      </div>
      <div className="p-3 flex flex-col gap-1">
        <p className="text-sm font-semibold text-navy line-clamp-2">{product.name}</p>
        <Price product={product} />
        <div className="flex items-center justify-between gap-2">
          <StockLine product={product} />
          <span className="text-xs text-muted">👁 {formatViews(product.views_count)}</span>
        </div>
      </div>
    </button>
  );
}
