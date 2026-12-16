import React, { useMemo, useRef, useState } from 'react';
import {
  Barcode,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  PackagePlus,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { DrugSchedule, GstRate, Item, StorageCondition } from '../types/erp';
import { useErp } from '../store/erpStore';
import { formatINR, round2 } from '../lib/gst';
import {
  catalogEntryToNewItem,
  INDIAN_MEDICINE_CATALOG,
  searchIndianMedicineCatalog,
  type IndianCatalogMedicine,
} from '../data/indianMedicineCatalog';
import {
  downloadSamplePurchaseCsv,
  extractNormalizedImportLines,
  parsePurchaseFile,
  type ImportColumnField,
  type ParsedSpreadsheet,
} from '../lib/purchaseImport';

interface DraftPurchaseLine {
  key: string;
  item_id: string;
  batch_no: string;
  expiry_date: string;
  billed_qty: number;
  free_qty: number;
  mrp: number;
  ptr: number;
  sale_rate: number;
  discount_pct: number;
  rate_diff: number;
}

function defaultExpiryIso(monthsAhead = 18): string {
  const d = new Date();
  d.setMonth(d.getMonth() + monthsAhead);
  return d.toISOString().slice(0, 10);
}

function generateAutoSku(name: string): string {
  const clean = name
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return `MED-${clean || 'ITEM'}-${Math.floor(10 + Math.random() * 89)}`;
}

const MAPPING_LABELS: Array<{ field: ImportColumnField; label: string }> = [
  { field: 'item_name', label: 'Medicine Name *' },
  { field: 'batch_no', label: 'Batch No' },
  { field: 'expiry_date', label: 'Expiry Date' },
  { field: 'billed_qty', label: 'Billed Qty' },
  { field: 'free_qty', label: 'Free Qty' },
  { field: 'ptr', label: 'PTR / Rate' },
  { field: 'mrp', label: 'MRP' },
  { field: 'discount_pct', label: 'Disc %' },
  { field: 'gst_rate', label: 'GST %' },
  { field: 'hsn_code', label: 'HSN Code' },
  { field: 'barcode', label: 'Barcode' },
  { field: 'generic_name', label: 'Generic / Salt' },
];

export const PurchasesPage: React.FC = () => {
  const {
    locations,
    suppliers,
    items,
    batches,
    purchases,
    createPurchaseInvoice,
    addItemMaster,
    addItemsBulk,
    addSupplier,
    getItemById,
    pushToast,
  } = useErp();

  const godown = locations.find((l) => l.location_type === 'godown') ?? locations[0];
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [entryType, setEntryType] = useState<'purchase' | 'purchase_return'>('purchase');
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [supplierInvNo, setSupplierInvNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'partial' | 'credit'>('credit');
  const [schemeDiscount, setSchemeDiscount] = useState(0);
  const [rateDiffAdj, setRateDiffAdj] = useState(0);
  const [notes, setNotes] = useState('');
  const [barcodeScan, setBarcodeScan] = useState('');
  const [libraryQuery, setLibraryQuery] = useState('');
  const [showPickerDropdown, setShowPickerDropdown] = useState(false);
  const [lines, setLines] = useState<DraftPurchaseLine[]>([]);

  // Quick-Add New Medicine Modal State (Option 1)
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickCatalogSearch, setQuickCatalogSearch] = useState('');
  const [quickForm, setQuickForm] = useState({
    barcode: '',
    sku: '',
    name: '',
    generic_name: '',
    manufacturer: '',
    category: 'Tablets',
    hsn_code: '30049099',
    gst_rate: 12 as GstRate,
    drug_schedule: 'OTC' as DrugSchedule,
    storage_condition: 'Ambient' as StorageCondition,
    pack_unit: 'Strip',
    loose_unit: 'Tablet',
    units_per_pack: 10,
    allow_loose_sale: true,
    is_batch_tracked: true,
    batch_no: '',
    expiry_date: defaultExpiryIso(),
    billed_qty: 20,
    free_qty: 0,
    mrp: 100,
    ptr: 70,
    sale_rate: 92,
  });

  // CSV / Excel Distributor Bill Import Modal State (Option 3)
  const [parsedSheet, setParsedSheet] = useState<ParsedSpreadsheet | null>(null);
  const [showColumnMapper, setShowColumnMapper] = useState(false);

  const addLineForItem = (
    item: Item,
    overrides?: Partial<Omit<DraftPurchaseLine, 'key' | 'item_id'>>
  ) => {
    const latestBatch = batches.find((b) => b.item_id === item.id);
    const defaultMrp = overrides?.mrp ?? latestBatch?.mrp ?? 150;
    const defaultPtr = overrides?.ptr ?? latestBatch?.purchase_rate ?? round2(defaultMrp * 0.72);
    const defaultSale = overrides?.sale_rate ?? latestBatch?.sale_rate ?? round2(defaultMrp * 0.92);

    setLines((prev) => [
      ...prev,
      {
        key: `${item.id}-${Date.now()}-${Math.random()}`,
        item_id: item.id,
        batch_no:
          overrides?.batch_no ??
          `B${new Date().getFullYear().toString().slice(-2)}${String(
            Math.floor(100 + Math.random() * 899)
          )}`,
        expiry_date: item.is_batch_tracked ? (overrides?.expiry_date ?? defaultExpiryIso()) : '',
        billed_qty: overrides?.billed_qty ?? 20,
        free_qty: overrides?.free_qty ?? 0,
        mrp: defaultMrp,
        ptr: defaultPtr,
        sale_rate: defaultSale,
        discount_pct: overrides?.discount_pct ?? 0,
        rate_diff: overrides?.rate_diff ?? 0,
      },
    ]);
  };

  const handleAddFromIndianCatalog = (entry: IndianCatalogMedicine, barcode = '') => {
    // Avoid duplicating if already in Item Master
    const existing = items.find(
      (i) =>
        i.sku.toLowerCase() === entry.sku.toLowerCase() ||
        i.name.toLowerCase() === entry.name.toLowerCase()
    );
    const targetItem = existing ?? addItemMaster(catalogEntryToNewItem(entry, barcode));
    const mrp = entry.indicative_mrp;
    addLineForItem(targetItem, {
      mrp,
      ptr: round2(mrp * 0.7),
      sale_rate: round2(mrp * 0.92),
    });
    if (!existing) {
      pushToast(`Added "${targetItem.name}" from Indian Medicine Library to Item Master.`, 'info');
    }
    setLibraryQuery('');
    setShowPickerDropdown(false);
  };

  const openQuickAddModal = (prefillBarcode = '', prefillName = '') => {
    setQuickCatalogSearch('');
    setQuickForm({
      barcode: prefillBarcode,
      sku: prefillName ? generateAutoSku(prefillName) : '',
      name: prefillName,
      generic_name: '',
      manufacturer: '',
      category: 'Tablets',
      hsn_code: '30049099',
      gst_rate: 12,
      drug_schedule: 'OTC',
      storage_condition: 'Ambient',
      pack_unit: 'Strip',
      loose_unit: 'Tablet',
      units_per_pack: 10,
      allow_loose_sale: true,
      is_batch_tracked: true,
      batch_no: `B${new Date().getFullYear().toString().slice(-2)}${String(
        Math.floor(100 + Math.random() * 899)
      )}`,
      expiry_date: defaultExpiryIso(),
      billed_qty: 20,
      free_qty: 0,
      mrp: 100,
      ptr: 70,
      sale_rate: 92,
    });
    setShowQuickAdd(true);
  };

  const applyCatalogPresetToQuickForm = (entry: IndianCatalogMedicine) => {
    setQuickForm((prev) => ({
      ...prev,
      sku: entry.sku,
      name: entry.name,
      generic_name: entry.generic_name,
      manufacturer: entry.manufacturer,
      category: entry.category,
      hsn_code: entry.hsn_code,
      gst_rate: entry.gst_rate,
      drug_schedule: entry.drug_schedule,
      storage_condition: entry.storage_condition,
      pack_unit: entry.pack_unit,
      loose_unit: entry.loose_unit,
      units_per_pack: entry.units_per_pack,
      allow_loose_sale: entry.allow_loose_sale,
      is_batch_tracked: entry.is_batch_tracked,
      mrp: entry.indicative_mrp,
      ptr: round2(entry.indicative_mrp * 0.7),
      sale_rate: round2(entry.indicative_mrp * 0.92),
    }));
  };

  const handleSaveQuickMedicine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickForm.name.trim()) {
      pushToast('Medicine brand name is required.', 'error');
      return;
    }

    const created = addItemMaster({
      sku: quickForm.sku.trim() || generateAutoSku(quickForm.name),
      barcode: quickForm.barcode.trim(),
      name: quickForm.name.trim(),
      generic_name: quickForm.generic_name.trim(),
      manufacturer: quickForm.manufacturer.trim(),
      category: quickForm.category.trim() || 'Tablets',
      hsn_code: quickForm.hsn_code.trim() || '30049099',
      gst_rate: quickForm.gst_rate,
      drug_schedule: quickForm.drug_schedule,
      storage_condition: quickForm.storage_condition,
      pack_unit: quickForm.pack_unit.trim() || 'Strip',
      loose_unit: quickForm.loose_unit.trim() || 'Tablet',
      units_per_pack: Math.max(1, quickForm.units_per_pack),
      allow_loose_sale: quickForm.allow_loose_sale,
      is_batch_tracked: quickForm.is_batch_tracked,
      reorder_level_godown: 40,
      reorder_level_shop: 10,
      is_ecommerce_listed: quickForm.drug_schedule !== 'H1' && quickForm.drug_schedule !== 'X',
    });

    addLineForItem(created, {
      batch_no: quickForm.batch_no.trim().toUpperCase() || 'B2601',
      expiry_date: quickForm.is_batch_tracked ? quickForm.expiry_date : '',
      billed_qty: quickForm.billed_qty,
      free_qty: quickForm.free_qty,
      mrp: quickForm.mrp,
      ptr: quickForm.ptr,
      sale_rate: quickForm.sale_rate,
    });

    pushToast(`Saved "${created.name}" to Item Master and added to GRN.`, 'success');
    setShowQuickAdd(false);
  };

  const handleBarcodeAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = barcodeScan.trim();
    const q = raw.toLowerCase();
    if (!q) return;

    const matchInMaster = items.find(
      (i) =>
        (i.barcode && i.barcode.toLowerCase() === q) ||
        i.sku.toLowerCase() === q ||
        i.name.toLowerCase() === q
    );
    if (matchInMaster) {
      addLineForItem(matchInMaster);
      setBarcodeScan('');
      return;
    }

    const matchInCatalog = INDIAN_MEDICINE_CATALOG.find(
      (c) => c.sku.toLowerCase() === q || c.name.toLowerCase() === q
    );
    if (matchInCatalog) {
      handleAddFromIndianCatalog(matchInCatalog);
      setBarcodeScan('');
      return;
    }

    // Option 1: Scan-to-Create when scanned barcode is unknown!
    const looksLikeBarcode = /^[a-z0-9-_]{4,}$/i.test(raw) && !raw.includes(' ');
    openQuickAddModal(looksLikeBarcode ? raw : '', looksLikeBarcode ? '' : raw);
    setBarcodeScan('');
    pushToast(
      `Code "${raw}" not found in master. Quick-add to save & include in this purchase.`,
      'info'
    );
  };

  // Unified Picker Search Results (Active Store Master + Indian Reference Library)
  const pickerResults = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    const masterMatches = q
      ? items.filter(
          (i) =>
            i.name.toLowerCase().includes(q) ||
            i.generic_name.toLowerCase().includes(q) ||
            i.sku.toLowerCase().includes(q) ||
            i.barcode.toLowerCase().includes(q)
        )
      : items;

    const existingNames = new Set(items.map((i) => i.name.toLowerCase()));
    const catalogMatches = searchIndianMedicineCatalog(libraryQuery, 15).filter(
      (c) => !existingNames.has(c.name.toLowerCase())
    );

    return {
      masterMatches: masterMatches.slice(0, 8),
      catalogMatches: catalogMatches.slice(0, 12),
    };
  }, [items, libraryQuery]);

  // Quick-Add Modal Catalog Suggestions
  const quickCatalogSuggestions = useMemo(
    () => searchIndianMedicineCatalog(quickCatalogSearch, 6),
    [quickCatalogSearch]
  );

  // Option 3: File Upload Handler for CSV / Excel Distributor Bills
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parsePurchaseFile(file);
      setParsedSheet(parsed);
      setShowColumnMapper(false);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Unable to parse uploaded CSV/Excel file.',
        'error'
      );
    }
  };

  const normalizedPreview = useMemo(() => {
    if (!parsedSheet) return [];
    const linesFromSheet = extractNormalizedImportLines(parsedSheet.rows, parsedSheet.mapping);
    return linesFromSheet.map((row) => {
      const matchedMaster = items.find(
        (i) =>
          (row.barcode && i.barcode.toLowerCase() === row.barcode.toLowerCase()) ||
          (row.sku && i.sku.toLowerCase() === row.sku.toLowerCase()) ||
          i.name.toLowerCase() === row.itemName.toLowerCase()
      );
      const matchedCatalog = !matchedMaster
        ? INDIAN_MEDICINE_CATALOG.find(
            (c) =>
              (row.sku && c.sku.toLowerCase() === row.sku.toLowerCase()) ||
              c.name.toLowerCase() === row.itemName.toLowerCase()
          )
        : undefined;

      const status: 'master' | 'library' | 'new' = matchedMaster
        ? 'master'
        : matchedCatalog
        ? 'library'
        : 'new';

      return {
        ...row,
        matchedMaster,
        matchedCatalog,
        status,
      };
    });
  }, [parsedSheet, items]);

  const detectedMatchedSupplier = useMemo(() => {
    const metaName = parsedSheet?.metadata.supplierName.trim();
    if (!metaName) return null;
    const primary = metaName.split(',')[0].trim().toLowerCase();
    return (
      suppliers.find(
        (s) =>
          s.name.toLowerCase() === metaName.toLowerCase() ||
          s.name.toLowerCase() === primary ||
          s.name.toLowerCase().includes(primary) ||
          primary.includes(s.name.toLowerCase())
      ) ?? null
    );
  }, [parsedSheet, suppliers]);

  const handleConfirmImportToGrn = () => {
    if (!parsedSheet || normalizedPreview.length === 0) {
      pushToast('No valid rows matched. Check your Medicine Name column mapping.', 'error');
      return;
    }

    const { metadata } = parsedSheet;
    if (metadata.billNo && !supplierInvNo.trim()) {
      setSupplierInvNo(metadata.billNo);
    }
    if (metadata.invoiceDate) {
      setInvoiceDate(metadata.invoiceDate);
    }
    if (metadata.supplierName.trim()) {
      if (detectedMatchedSupplier) {
        setSupplierId(detectedMatchedSupplier.id);
      } else {
        const primaryName = metadata.supplierName.split(',')[0].trim();
        const cityPart = metadata.supplierName.includes(',')
          ? metadata.supplierName.split(',').slice(1).join(',').trim()
          : '';
        const newSup = addSupplier({
          name: primaryName,
          gstin: metadata.supplierGstin,
          drug_license_no: '',
          phone: '',
          email: '',
          address: cityPart,
          state: 'Maharashtra',
          credit_days: 30,
          opening_balance: 0,
        });
        setSupplierId(newSup.id);
      }
    }

    // Collect deduplicated new items to create in Item Master
    const toCreateMap = new Map<string, Omit<Item, 'id'>>();
    const rowItemKey = (r: (typeof normalizedPreview)[number]) =>
      (r.barcode || r.sku || r.itemName).toLowerCase();

    for (const r of normalizedPreview) {
      if (r.matchedMaster) continue;
      const key = rowItemKey(r);
      if (toCreateMap.has(key)) continue;

      if (r.matchedCatalog) {
        toCreateMap.set(key, catalogEntryToNewItem(r.matchedCatalog, r.barcode));
      } else {
        const derivedCategory =
          r.packUnit === 'Bottle'
            ? 'Syrups'
            : r.packUnit === 'Tube'
            ? 'Topicals'
            : r.looseUnit === 'Sachet'
            ? 'OTC & First Aid'
            : 'Tablets';
        toCreateMap.set(key, {
          sku: r.sku || generateAutoSku(r.itemName),
          barcode: r.barcode,
          name: r.itemName,
          generic_name: r.genericName,
          manufacturer: r.manufacturer,
          category: derivedCategory,
          hsn_code: r.hsnCode || '30049099',
          gst_rate: r.gstRate,
          drug_schedule: r.drugSchedule,
          storage_condition: 'Ambient',
          pack_unit: r.packUnit || 'Strip',
          loose_unit: r.looseUnit || 'Tablet',
          units_per_pack: Math.max(1, r.unitsPerPack || 10),
          allow_loose_sale: r.allowLooseSale,
          is_batch_tracked: true,
          reorder_level_godown: 40,
          reorder_level_shop: 10,
          is_ecommerce_listed: r.drugSchedule !== 'H1' && r.drugSchedule !== 'X',
        });
      }
    }

    const keysOrder = Array.from(toCreateMap.keys());
    const createdItems = addItemsBulk(keysOrder.map((k) => toCreateMap.get(k)!));
    const createdLookup = new Map<string, Item>();
    keysOrder.forEach((k, idx) => {
      if (createdItems[idx]) createdLookup.set(k, createdItems[idx]);
    });

    const newLines: DraftPurchaseLine[] = [];
    normalizedPreview.forEach((r, idx) => {
      const targetItem = r.matchedMaster ?? createdLookup.get(rowItemKey(r));
      if (!targetItem) return;
      newLines.push({
        key: `${targetItem.id}-imp-${Date.now()}-${idx}`,
        item_id: targetItem.id,
        batch_no: r.batchNo,
        expiry_date: r.expiryDate || defaultExpiryIso(),
        billed_qty: r.billedQty,
        free_qty: r.freeQty,
        mrp: r.mrp,
        ptr: r.ptr,
        sale_rate: r.saleRate,
        discount_pct: r.discountPct,
        rate_diff: r.rateDiff,
      });
    });

    setLines((prev) => [...prev, ...newLines]);
    setParsedSheet(null);
    pushToast(
      `Imported ${newLines.length} purchase lines${
        createdItems.length > 0 ? ` (${createdItems.length} new medicines added to library)` : ''
      }.`,
      'success'
    );
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let gstSum = 0;
    for (const l of lines) {
      const item = getItemById(l.item_id);
      const taxable = Math.max(0, l.billed_qty * l.ptr * (1 - l.discount_pct / 100) + l.rate_diff);
      const gst = taxable * ((item?.gst_rate ?? 12) / 100);
      subtotal += taxable;
      gstSum += gst;
    }
    const net = Math.round(subtotal - schemeDiscount + rateDiffAdj + gstSum);
    return { subtotal: round2(subtotal), gstSum: round2(gstSum), net };
  }, [lines, getItemById, schemeDiscount, rateDiffAdj]);

  const handlePostGrn = () => {
    if (!godown) return;
    if (!supplierId) {
      pushToast('Select a supplier first.', 'error');
      return;
    }
    if (!lines.length) {
      pushToast('Add at least one medicine batch row.', 'error');
      return;
    }
    const res = createPurchaseInvoice({
      location_id: godown.id,
      supplier_id: supplierId,
      supplier_invoice_no: supplierInvNo || 'SUP-INV',
      invoice_date: invoiceDate,
      entry_type: entryType,
      scheme_discount: schemeDiscount,
      rate_diff_adjustment: rateDiffAdj,
      payment_status: paymentStatus,
      notes,
      lines: lines.map((l) => ({
        item_id: l.item_id,
        batch_no: l.batch_no,
        expiry_date: l.expiry_date || null,
        billed_qty: l.billed_qty,
        free_qty: l.free_qty,
        mrp: l.mrp,
        ptr: l.ptr,
        sale_rate: l.sale_rate,
        discount_pct: l.discount_pct,
        rate_diff: l.rate_diff,
      })),
    });

    if (!res.ok || !res.purchase) {
      pushToast(res.error ?? 'Unable to post GRN.', 'error');
      return;
    }

    pushToast(
      `Posted ${res.purchase.grn_no} to ${godown.name} (${formatINR(res.purchase.net_total)}).`,
      'success'
    );
    setLines([]);
    setSupplierInvNo('');
    setSchemeDiscount(0);
    setRateDiffAdj(0);
    setNotes('');
  };

  return (
    <div className="space-y-6">
      {/* Hidden File Input for PDF / CSV / Excel Import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.csv,.xlsx,.xls,application/pdf"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* Godown GRN / Purchase Entry Form */}
      <div className="bg-white border border-[#E9EAF0] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E9EAF0]">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              Godown Purchase Entry (GRN) &amp; Purchase Returns
            </h2>
            <p className="text-xs text-[#6B7280]">
              Receiving Location: <span className="font-semibold text-[#111827]">{godown?.name}</span> · Scan barcodes, pick from Indian Medicine Library, or import distributor PDF / CSV / Excel bills
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={downloadSamplePurchaseCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E9EAF0] bg-white text-xs font-medium text-[#4B5563] hover:text-[#111827]"
              title="Download sample distributor CSV template"
            >
              <Download className="w-3.5 h-3.5" /> Sample CSV
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#5B5BD6]/30 bg-[#EEEEFB] text-xs font-semibold text-[#5B5BD6] hover:bg-[#5B5BD6] hover:text-white transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Import Bill (PDF / CSV / Excel)
            </button>
            <button
              type="button"
              onClick={() => openQuickAddModal()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E1E3A] text-white text-xs font-semibold hover:bg-[#2A2A52]"
            >
              <PackagePlus className="w-3.5 h-3.5" /> New Medicine
            </button>

            <div className="flex items-center gap-1 pl-1 border-l border-[#E9EAF0]">
              <button
                type="button"
                onClick={() => setEntryType('purchase')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  entryType === 'purchase'
                    ? 'bg-[#5B5BD6] text-white'
                    : 'bg-[#F7F7FB] text-[#4B5563]'
                }`}
              >
                Purchase GRN
              </button>
              <button
                type="button"
                onClick={() => setEntryType('purchase_return')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  entryType === 'purchase_return'
                    ? 'bg-red-600 text-white'
                    : 'bg-[#F7F7FB] text-[#4B5563]'
                }`}
              >
                Purchase Return
              </button>
            </div>
          </div>
        </div>

        {/* Supplier & Bill Header */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
              Supplier / Company
            </label>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E9EAF0] rounded-lg bg-white"
            >
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.gstin})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
              Supplier Invoice No.
            </label>
            <input
              type="text"
              value={supplierInvNo}
              onChange={(e) => setSupplierInvNo(e.target.value)}
              placeholder="e.g. CIPLA-MH-90211"
              className="w-full px-3 py-2 text-xs tabular-nums border border-[#E9EAF0] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
              Invoice Date
            </label>
            <input
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="w-full px-3 py-2 text-xs tabular-nums border border-[#E9EAF0] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
              Payment Terms
            </label>
            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value as 'paid' | 'partial' | 'credit')}
              className="w-full px-3 py-2 text-xs border border-[#E9EAF0] rounded-lg bg-white"
            >
              <option value="credit">Credit (Payable)</option>
              <option value="paid">Paid</option>
              <option value="partial">Partial</option>
            </select>
          </div>
        </div>

        {/* Add Line Bar: Barcode Scan-to-Create + Unified Master & Indian Medicine Library Search */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
          <form onSubmit={handleBarcodeAdd} className="lg:col-span-5 flex gap-2">
            <div className="relative flex-1">
              <Barcode className="w-4 h-4 text-[#5B5BD6] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={barcodeScan}
                onChange={(e) => setBarcodeScan(e.target.value)}
                placeholder="Scan barcode or SKU + Enter (auto-creates if new)..."
                className="w-full pl-9 pr-3 py-2 text-xs tabular-nums bg-[#F7F7FB] border border-[#E9EAF0] rounded-lg focus:bg-white focus:outline-none focus:border-[#5B5BD6]"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-[#1E1E3A] text-white text-xs font-semibold shrink-0"
            >
              Scan / Add
            </button>
          </form>

          {/* Search Store Master + Indian Medicine Library */}
          <div className="lg:col-span-7 relative">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={libraryQuery}
              onFocus={() => setShowPickerDropdown(true)}
              onChange={(e) => {
                setLibraryQuery(e.target.value);
                setShowPickerDropdown(true);
              }}
              placeholder={`Search your Item Master (${items.length}) or Indian Medicine Library (${INDIAN_MEDICINE_CATALOG.length}+ brands, salts)...`}
              className="w-full pl-9 pr-20 py-2 text-xs border border-[#E9EAF0] rounded-lg bg-white focus:outline-none focus:border-[#5B5BD6]"
            />
            {showPickerDropdown && (
              <button
                type="button"
                onClick={() => setShowPickerDropdown(false)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-medium text-[#6B7280] hover:text-[#111827]"
              >
                Close
              </button>
            )}

            {showPickerDropdown && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-[#E9EAF0] rounded-xl shadow-xl max-h-80 overflow-y-auto divide-y divide-[#E9EAF0]">
                {pickerResults.masterMatches.length > 0 && (
                  <div className="p-2">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
                      In Your Store Item Master
                    </div>
                    {pickerResults.masterMatches.map((it) => (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => {
                          addLineForItem(it);
                          setLibraryQuery('');
                          setShowPickerDropdown(false);
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F7F7FB] flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#111827] truncate">{it.name}</div>
                          <div className="text-[11px] text-[#6B7280] truncate">
                            {it.generic_name} · HSN <span className="tabular-nums">{it.hsn_code}</span> ({it.gst_rate}%)
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                          + Add Line
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {pickerResults.catalogMatches.length > 0 && (
                  <div className="p-2 bg-[#F7F7FB]/60">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#5B5BD6] flex items-center gap-1">
                      <Sparkles className="w-3 h-3" /> Indian Medicine Library (Auto-adds to Master)
                    </div>
                    {pickerResults.catalogMatches.map((cat) => (
                      <button
                        key={cat.sku}
                        type="button"
                        onClick={() => handleAddFromIndianCatalog(cat)}
                        className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-white flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#111827] truncate">
                            {cat.name}{' '}
                            <span className="text-[10px] font-normal text-[#6B7280]">
                              · {cat.manufacturer}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#6B7280] truncate">
                            {cat.generic_name} · Sch {cat.drug_schedule} · MRP ₹{cat.indicative_mrp.toFixed(2)}
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-[#5B5BD6] shrink-0">
                          + Add &amp; Save
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {pickerResults.masterMatches.length === 0 &&
                  pickerResults.catalogMatches.length === 0 && (
                    <div className="p-4 text-center space-y-2 text-xs">
                      <div className="text-[#6B7280]">
                        No medicine matched "{libraryQuery}".
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowPickerDropdown(false);
                          openQuickAddModal('', libraryQuery);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5B5BD6] text-white font-semibold"
                      >
                        <Plus className="w-3.5 h-3.5" /> Create "{libraryQuery}" &amp; Add to Bill
                      </button>
                    </div>
                  )}
              </div>
            )}
          </div>
        </div>

        {/* Purchase Lines Table */}
        {lines.length > 0 && (
          <div className="overflow-x-auto border border-[#E9EAF0] rounded-lg">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                  <th className="py-2 px-2.5 font-medium">Medicine</th>
                  <th className="py-2 px-2 font-medium">Batch No</th>
                  <th className="py-2 px-2 font-medium">Expiry</th>
                  <th className="py-2 px-2 font-medium text-right">Billed</th>
                  <th className="py-2 px-2 font-medium text-right">Free</th>
                  <th className="py-2 px-2 font-medium text-right">PTR</th>
                  <th className="py-2 px-2 font-medium text-right">MRP</th>
                  <th className="py-2 px-2 font-medium text-right">Sale Rate</th>
                  <th className="py-2 px-2 font-medium text-right">Disc%</th>
                  <th className="py-2 px-2 font-medium text-right">Rate Diff</th>
                  <th className="py-2 px-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAF0]">
                {lines.map((l) => {
                  const item = getItemById(l.item_id);
                  const update = (patch: Partial<DraftPurchaseLine>) =>
                    setLines((prev) => prev.map((x) => (x.key === l.key ? { ...x, ...patch } : x)));
                  return (
                    <tr key={l.key}>
                      <td className="py-2 px-2.5 font-semibold text-[#111827] min-w-[160px]">
                        {item?.name}
                        <div className="text-[10px] tabular-nums text-[#6B7280]">
                          GST {item?.gst_rate}% · {item?.pack_unit}
                        </div>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={l.batch_no}
                          onChange={(e) => update({ batch_no: e.target.value })}
                          className="w-24 px-2 py-1 border border-[#E9EAF0] rounded tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-2">
                        {item?.is_batch_tracked ? (
                          <input
                            type="date"
                            value={l.expiry_date}
                            onChange={(e) => update({ expiry_date: e.target.value })}
                            className="px-2 py-1 border border-[#E9EAF0] rounded tabular-nums"
                          />
                        ) : (
                          <span className="text-[#6B7280]">Non-Expiry</span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          value={l.billed_qty}
                          onChange={(e) => update({ billed_qty: Number(e.target.value) || 0 })}
                          className="w-16 px-1.5 py-1 border border-[#E9EAF0] rounded tabular-nums text-right"
                        />
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          value={l.free_qty}
                          onChange={(e) => update({ free_qty: Number(e.target.value) || 0 })}
                          className="w-14 px-1.5 py-1 border border-[#E9EAF0] rounded tabular-nums text-right"
                        />
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          step={0.5}
                          value={l.ptr}
                          onChange={(e) => update({ ptr: Number(e.target.value) || 0 })}
                          className="w-20 px-1.5 py-1 border border-[#E9EAF0] rounded tabular-nums text-right"
                        />
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          step={0.5}
                          value={l.mrp}
                          onChange={(e) => update({ mrp: Number(e.target.value) || 0 })}
                          className="w-20 px-1.5 py-1 border border-[#E9EAF0] rounded tabular-nums text-right"
                        />
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          step={0.5}
                          value={l.sale_rate}
                          onChange={(e) => update({ sale_rate: Number(e.target.value) || 0 })}
                          className="w-20 px-1.5 py-1 border border-[#E9EAF0] rounded tabular-nums text-right"
                        />
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          step={0.5}
                          value={l.discount_pct}
                          onChange={(e) => update({ discount_pct: Number(e.target.value) || 0 })}
                          className="w-14 px-1.5 py-1 border border-[#E9EAF0] rounded tabular-nums text-right"
                        />
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          step={1}
                          value={l.rate_diff}
                          onChange={(e) => update({ rate_diff: Number(e.target.value) || 0 })}
                          className="w-16 px-1.5 py-1 border border-[#E9EAF0] rounded tabular-nums text-right"
                        />
                      </td>
                      <td className="py-2 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                          className="text-gray-400 hover:text-red-600"
                          aria-label="Delete purchase row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer Totals & Submit */}
        <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1 max-w-xl">
            <div>
              <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
                Scheme Discount (₹)
              </label>
              <input
                type="number"
                value={schemeDiscount}
                onChange={(e) => setSchemeDiscount(Number(e.target.value) || 0)}
                className="w-full px-3 py-1.5 text-xs tabular-nums border border-[#E9EAF0] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
                Rate Diff Adj (₹)
              </label>
              <input
                type="number"
                value={rateDiffAdj}
                onChange={(e) => setRateDiffAdj(Number(e.target.value) || 0)}
                className="w-full px-3 py-1.5 text-xs tabular-nums border border-[#E9EAF0] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
                Dock / Cold-Chain Note
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Temp / remarks"
                className="w-full px-3 py-1.5 text-xs border border-[#E9EAF0] rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center gap-5">
            <div className="text-right text-xs">
              <div className="text-[#6B7280]">
                Taxable: <span className="tabular-nums">{formatINR(totals.subtotal)}</span> · GST:{' '}
                <span className="tabular-nums">{formatINR(totals.gstSum)}</span>
              </div>
              <div className="text-lg font-bold tabular-nums text-[#111827]">
                Net: {formatINR(totals.net)}
              </div>
            </div>
            <button
              type="button"
              onClick={handlePostGrn}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#5B5BD6] text-white text-xs font-semibold hover:bg-[#4A4AC4]"
            >
              <Plus className="w-4 h-4" />
              {entryType === 'purchase' ? 'Post Godown GRN' : 'Post Purchase Return'}
            </button>
          </div>
        </div>
      </div>

      {/* Purchase Register History */}
      <div className="bg-white border border-[#E9EAF0] rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Truck className="w-4 h-4 text-[#5B5BD6]" />
          <h3 className="text-sm font-semibold text-[#111827]">
            Godown Purchase &amp; Return Register
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E9EAF0] text-[#6B7280] text-left">
                <th className="py-2.5 font-medium">GRN No</th>
                <th className="py-2.5 font-medium">Supplier &amp; Inv</th>
                <th className="py-2.5 font-medium">Date</th>
                <th className="py-2.5 font-medium">Type</th>
                <th className="py-2.5 font-medium text-right">Taxable</th>
                <th className="py-2.5 font-medium text-right">CGST+SGST</th>
                <th className="py-2.5 font-medium text-right">Net Total</th>
                <th className="py-2.5 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAF0]">
              {purchases.map((p) => {
                const sup = suppliers.find((s) => s.id === p.supplier_id);
                return (
                  <tr key={p.id}>
                    <td className="py-3 tabular-nums font-semibold text-[#111827]">{p.grn_no}</td>
                    <td className="py-3">
                      <div className="font-medium text-[#111827]">{sup?.name}</div>
                      <div className="text-[11px] tabular-nums text-[#6B7280]">
                        {p.supplier_invoice_no} · {p.items.length} batches
                      </div>
                    </td>
                    <td className="py-3 tabular-nums text-[#6B7280]">{p.invoice_date}</td>
                    <td className="py-3 capitalize font-medium">
                      <span className={p.entry_type === 'purchase_return' ? 'text-red-600' : 'text-[#111827]'}>
                        {p.entry_type.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 text-right tabular-nums">{formatINR(p.subtotal)}</td>
                    <td className="py-3 text-right tabular-nums">
                      {formatINR(p.cgst_total + p.sgst_total)}
                    </td>
                    <td className="py-3 text-right tabular-nums font-semibold">
                      {formatINR(p.net_total)}
                    </td>
                    <td className="py-3 text-right uppercase text-[11px] font-semibold text-[#5B5BD6]">
                      {p.payment_status}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal 1: Quick-Add New Medicine + Scan-to-Create (Options 1 & 2) */}
      {showQuickAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveQuickMedicine}
            className="bg-white border border-[#E9EAF0] rounded-2xl shadow-xl max-w-2xl w-full p-5 space-y-4 max-h-[92vh] overflow-y-auto text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E9EAF0]">
              <div>
                <h3 className="text-sm font-bold text-[#111827]">
                  Quick-Add Medicine &amp; Receive Batch into Godown
                </h3>
                <p className="text-[11px] text-[#6B7280]">
                  Saves to your unified Item Master (available to Godown &amp; all 3 Shops) and adds to this GRN bill
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickAdd(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Autofill from Indian Medicine Library */}
            <div className="bg-[#F7F7FB] border border-[#E9EAF0] rounded-xl p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5B5BD6]">
                <Sparkles className="w-3.5 h-3.5" />
                Autofill from Indian Medicine Library ({INDIAN_MEDICINE_CATALOG.length}+ common medicines)
              </div>
              <input
                type="text"
                value={quickCatalogSearch}
                onChange={(e) => setQuickCatalogSearch(e.target.value)}
                placeholder="Type brand or salt (e.g. Pan 40, Montair, Zerodol, Glycomet)..."
                className="w-full px-3 py-1.5 bg-white border border-[#E9EAF0] rounded-lg focus:outline-none focus:border-[#5B5BD6]"
              />
              {quickCatalogSearch.trim().length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {quickCatalogSuggestions.map((entry) => (
                    <button
                      key={entry.sku}
                      type="button"
                      onClick={() => applyCatalogPresetToQuickForm(entry)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#E9EAF0] hover:border-[#5B5BD6] text-[11px] font-medium text-[#111827]"
                    >
                      {entry.name} <span className="text-[#6B7280]">· {entry.manufacturer}</span>
                    </button>
                  ))}
                  {quickCatalogSuggestions.length === 0 && (
                    <span className="text-[11px] text-[#6B7280]">
                      Not in starter library — fill details below to add custom item.
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[#6B7280] mb-1">Medicine Brand Name *</label>
                <input
                  required
                  type="text"
                  value={quickForm.name}
                  onChange={(e) => setQuickForm({ ...quickForm, name: e.target.value })}
                  placeholder="e.g. Montair-LC Tablet"
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Generic / Salt Composition</label>
                <input
                  type="text"
                  value={quickForm.generic_name}
                  onChange={(e) => setQuickForm({ ...quickForm, generic_name: e.target.value })}
                  placeholder="e.g. Montelukast 10mg + Levocetirizine 5mg"
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Scanned Barcode (EAN / Strip)</label>
                <input
                  type="text"
                  value={quickForm.barcode}
                  onChange={(e) => setQuickForm({ ...quickForm, barcode: e.target.value })}
                  placeholder="Scan or leave blank"
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Manufacturer / Company</label>
                <input
                  type="text"
                  value={quickForm.manufacturer}
                  onChange={(e) => setQuickForm({ ...quickForm, manufacturer: e.target.value })}
                  placeholder="e.g. Cipla Ltd"
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">HSN Code &amp; GST %</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={quickForm.hsn_code}
                    onChange={(e) => setQuickForm({ ...quickForm, hsn_code: e.target.value })}
                    className="flex-1 px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg"
                  />
                  <select
                    value={quickForm.gst_rate}
                    onChange={(e) =>
                      setQuickForm({ ...quickForm, gst_rate: Number(e.target.value) as GstRate })
                    }
                    className="px-2 py-2 border border-[#E9EAF0] rounded-lg bg-white"
                  >
                    <option value={0}>0%</option>
                    <option value={5}>5%</option>
                    <option value={12}>12%</option>
                    <option value={18}>18%</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Drug Schedule &amp; Pack Unit</label>
                <div className="flex gap-2">
                  <select
                    value={quickForm.drug_schedule}
                    onChange={(e) =>
                      setQuickForm({ ...quickForm, drug_schedule: e.target.value as DrugSchedule })
                    }
                    className="px-2 py-2 border border-[#E9EAF0] rounded-lg bg-white"
                  >
                    <option value="OTC">OTC</option>
                    <option value="H">Sch H</option>
                    <option value="H1">Sch H1</option>
                    <option value="X">Sch X</option>
                  </select>
                  <input
                    type="text"
                    value={quickForm.pack_unit}
                    onChange={(e) => setQuickForm({ ...quickForm, pack_unit: e.target.value })}
                    placeholder="Strip / Bottle"
                    className="flex-1 px-3 py-2 border border-[#E9EAF0] rounded-lg"
                  />
                </div>
              </div>
            </div>

            {/* First Purchase Batch Details */}
            <div className="pt-2 border-t border-[#E9EAF0]">
              <div className="text-[11px] font-semibold text-[#111827] mb-2">
                Purchase Batch Details (for this GRN)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#6B7280] mb-1">Batch No</label>
                  <input
                    type="text"
                    value={quickForm.batch_no}
                    onChange={(e) => setQuickForm({ ...quickForm, batch_no: e.target.value })}
                    className="w-full px-2.5 py-1.5 tabular-nums border border-[#E9EAF0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7280] mb-1">Expiry</label>
                  <input
                    type="date"
                    value={quickForm.expiry_date}
                    onChange={(e) => setQuickForm({ ...quickForm, expiry_date: e.target.value })}
                    className="w-full px-2 py-1.5 tabular-nums border border-[#E9EAF0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7280] mb-1">Billed Qty</label>
                  <input
                    type="number"
                    min={1}
                    value={quickForm.billed_qty}
                    onChange={(e) =>
                      setQuickForm({ ...quickForm, billed_qty: Number(e.target.value) || 1 })
                    }
                    className="w-full px-2.5 py-1.5 tabular-nums border border-[#E9EAF0] rounded-lg text-right"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7280] mb-1">PTR (₹)</label>
                  <input
                    type="number"
                    step={0.5}
                    value={quickForm.ptr}
                    onChange={(e) => setQuickForm({ ...quickForm, ptr: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-1.5 tabular-nums border border-[#E9EAF0] rounded-lg text-right"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7280] mb-1">MRP (₹)</label>
                  <input
                    type="number"
                    step={0.5}
                    value={quickForm.mrp}
                    onChange={(e) => setQuickForm({ ...quickForm, mrp: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-1.5 tabular-nums border border-[#E9EAF0] rounded-lg text-right"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7280] mb-1">Sale Rate (₹)</label>
                  <input
                    type="number"
                    step={0.5}
                    value={quickForm.sale_rate}
                    onChange={(e) =>
                      setQuickForm({ ...quickForm, sale_rate: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2.5 py-1.5 tabular-nums border border-[#E9EAF0] rounded-lg text-right"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E9EAF0]">
              <button
                type="button"
                onClick={() => setShowQuickAdd(false)}
                className="px-4 py-2 rounded-lg border border-[#E9EAF0] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#5B5BD6] text-white text-xs font-semibold hover:bg-[#4A4AC4]"
              >
                Save Medicine &amp; Add to Bill
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Zero-AI Distributor CSV / Excel Bill Import Review (Option 3) */}
      {parsedSheet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white border border-[#E9EAF0] rounded-2xl shadow-xl max-w-5xl w-full p-5 space-y-4 max-h-[92vh] flex flex-col text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E9EAF0]">
              <div>
                <h3 className="text-sm font-bold text-[#111827]">
                  Import Distributor Purchase Bill · {parsedSheet.fileName}
                </h3>
                <p className="text-[11px] text-[#6B7280]">
                  {normalizedPreview.length} rows ready · Any medicines not yet in your library will be added automatically to your Item Master
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowColumnMapper((v) => !v)}
                  className="px-3 py-1.5 rounded-lg border border-[#E9EAF0] bg-[#F7F7FB] font-semibold text-[#111827]"
                >
                  {showColumnMapper ? 'Hide Column Mapping' : 'Adjust Column Mapping'}
                </button>
                <button
                  type="button"
                  onClick={() => setParsedSheet(null)}
                  className="p-1 text-gray-400 hover:text-gray-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {showColumnMapper && (
              <div className="bg-[#F7F7FB] border border-[#E9EAF0] rounded-xl p-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {MAPPING_LABELS.map(({ field, label }) => (
                  <div key={field}>
                    <label className="block text-[10px] font-semibold text-[#6B7280] mb-1">
                      {label}
                    </label>
                    <select
                      value={parsedSheet.mapping[field] || ''}
                      onChange={(e) =>
                        setParsedSheet((prev) =>
                          prev
                            ? {
                                ...prev,
                                mapping: { ...prev.mapping, [field]: e.target.value },
                              }
                            : null
                        )
                      }
                      className="w-full px-2 py-1.5 rounded border border-[#E9EAF0] bg-white text-[11px]"
                    >
                      <option value="">-- Not Mapped --</option>
                      {parsedSheet.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}

            {(parsedSheet.metadata.billNo ||
              parsedSheet.metadata.invoiceDate ||
              parsedSheet.metadata.supplierName ||
              parsedSheet.metadata.reportedGrandTotal !== null) && (
              <div className="bg-[#EEEEFB] border border-[#5B5BD6]/20 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#111827]">
                  {parsedSheet.metadata.billNo && (
                    <span>
                      <span className="text-[#6B7280]">Bill No:</span>{' '}
                      <span className="font-semibold tabular-nums">{parsedSheet.metadata.billNo}</span>
                    </span>
                  )}
                  {parsedSheet.metadata.invoiceDate && (
                    <span>
                      <span className="text-[#6B7280]">Date:</span>{' '}
                      <span className="font-semibold tabular-nums">{parsedSheet.metadata.invoiceDate}</span>
                    </span>
                  )}
                  {parsedSheet.metadata.supplierName && (
                    <span>
                      <span className="text-[#6B7280]">Supplier:</span>{' '}
                      <span className="font-semibold">{parsedSheet.metadata.supplierName}</span>{' '}
                      <span className="text-[10px] font-semibold text-[#5B5BD6]">
                        ({detectedMatchedSupplier ? 'Matched' : 'Auto-Add Supplier'})
                      </span>
                    </span>
                  )}
                </div>
                {parsedSheet.metadata.reportedGrandTotal !== null && (
                  <div className="font-semibold text-[#111827] tabular-nums">
                    Bill Total: {formatINR(parsedSheet.metadata.reportedGrandTotal)}
                  </div>
                )}
              </div>
            )}

            <div className="flex-1 overflow-auto border border-[#E9EAF0] rounded-xl">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Medicine</th>
                    <th className="py-2.5 px-2 font-medium">Library Match</th>
                    <th className="py-2.5 px-2 font-medium">Batch</th>
                    <th className="py-2.5 px-2 font-medium">Expiry</th>
                    <th className="py-2.5 px-2 font-medium text-right">Qty</th>
                    <th className="py-2.5 px-2 font-medium text-right">PTR</th>
                    <th className="py-2.5 px-2 font-medium text-right">Disc</th>
                    <th className="py-2.5 px-2 font-medium text-right">MRP</th>
                    <th className="py-2.5 px-3 font-medium text-right">GST</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EAF0]">
                  {normalizedPreview.map((r) => (
                    <tr key={r.rowIndex}>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-[#111827]">
                          {r.itemName}
                          {r.drugSchedule !== 'OTC' && (
                            <span className="ml-1.5 text-[10px] font-semibold text-amber-700">
                              [Sch {r.drugSchedule}]
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#6B7280]">
                          {r.matchedCatalog?.generic_name ||
                            r.genericName ||
                            r.manufacturer ||
                            'Standard Item'}
                          {r.manufacturer && (r.matchedCatalog?.generic_name || r.genericName)
                            ? ` · ${r.manufacturer}`
                            : ''}
                          {r.barcode ? ` · ${r.barcode}` : ''}
                        </div>
                      </td>
                      <td className="py-2 px-2">
                        {r.status === 'master' ? (
                          <span className="font-semibold text-emerald-700">In Master</span>
                        ) : r.status === 'library' ? (
                          <span className="font-semibold text-[#5B5BD6]">
                            Auto-Add (Indian Library)
                          </span>
                        ) : (
                          <span className="font-semibold text-amber-700">
                            Auto-Create New
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 tabular-nums">{r.batchNo}</td>
                      <td className="py-2 px-2 tabular-nums">
                        {r.expiryDate || <span className="text-amber-600">Default +18m</span>}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {r.billedQty} {r.packUnit}
                        {r.freeQty > 0 ? ` + ${r.freeQty}` : ''}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">{formatINR(r.ptr)}</td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {r.discountPct > 0 ? `${r.discountPct}%` : '—'}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {formatINR(r.mrp)}
                        {!r.hasExplicitMrp && (
                          <span
                            className="ml-1 text-[10px] font-medium text-amber-700"
                            title="Bill did not list MRP; estimated from PTR + GST. Verify box MRP before posting."
                          >
                            (Est.)
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">{r.gstRate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E9EAF0]">
              <div className="text-[11px] text-[#6B7280]">
                {normalizedPreview.filter((r) => r.status !== 'master').length} new item(s) will be saved to your central Item Master automatically.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setParsedSheet(null)}
                  className="px-4 py-2 rounded-lg border border-[#E9EAF0] text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImportToGrn}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white text-xs font-semibold"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Import {normalizedPreview.length} Lines into GRN
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
