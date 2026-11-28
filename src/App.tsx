import { useMemo, useRef, useState, useCallback } from 'react';
import { jsPDF } from 'jspdf';
import {
  A3,
  PER_PAGE,
  buildPages,
  getSlots,
  pageSize,
  renderPageCanvas,
  type Config,
  type Photo,
} from './layout';

const defaultCfg: Config = {
  orientation: 'portrait',
  margin: 10,
  gap: 5,
  frame: 0,
  fit: 'cover',
  cutlines: false,
  copies: 1,
  fillLast: false,
};

function loadImage(file: File): Promise<Photo> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () =>
      resolve({
        id: Math.random().toString(36).slice(2),
        name: file.name,
        url,
        img,
      });
    img.onerror = reject;
    img.src = url;
  });
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <label className="text-sm font-medium text-slate-700">{label}</label>
        {hint && <span className="text-xs text-slate-400">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-slate-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-3 py-1.5 text-sm transition ${
            value === o.value ? 'bg-white font-medium text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Slider({
  value,
  onChange,
  min,
  max,
  step = 1,
  unit = 'มม.',
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-indigo-600"
      />
      <span className="w-16 shrink-0 text-right text-sm tabular-nums text-slate-600">
        {value} {unit}
      </span>
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-slate-700">
      {label}
      <span
        className={`relative h-6 w-11 rounded-full transition ${checked ? 'bg-indigo-600' : 'bg-slate-300'}`}
        onClick={(e) => {
          e.preventDefault();
          onChange(!checked);
        }}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
            checked ? 'left-[22px]' : 'left-0.5'
          }`}
        />
      </span>
    </label>
  );
}

export default function App() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [cfg, setCfg] = useState<Config>(defaultCfg);
  const [busy, setBusy] = useState<string | null>(null);
  const [dpi, setDpi] = useState(200);
  const [dragOver, setDragOver] = useState(false);
  const dragId = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Config>(k: K, v: Config[K]) => setCfg((c) => ({ ...c, [k]: v }));

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const imgs = Array.from(files).filter((f) => f.type.startsWith('image/'));
    const loaded = await Promise.all(imgs.map((f) => loadImage(f).catch(() => null)));
    setPhotos((p) => [...p, ...(loaded.filter(Boolean) as Photo[])]);
  }, []);

  const pages = useMemo(() => buildPages(photos, cfg), [photos, cfg]);
  const slots = useMemo(() => getSlots(cfg), [cfg]);
  const size = pageSize(cfg.orientation);
  const totalPrints = photos.length * cfg.copies;

  const move = (i: number, d: number) =>
    setPhotos((p) => {
      const j = i + d;
      if (j < 0 || j >= p.length) return p;
      const n = [...p];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const duplicate = (i: number) =>
    setPhotos((p) => {
      const n = [...p];
      n.splice(i + 1, 0, { ...p[i], id: Math.random().toString(36).slice(2) });
      return n;
    });
  const remove = (id: string) => setPhotos((p) => p.filter((x) => x.id !== id));

  const onDropThumb = (targetId: string) => {
    const from = dragId.current;
    dragId.current = null;
    if (!from || from === targetId) return;
    setPhotos((p) => {
      const a = p.findIndex((x) => x.id === from);
      const b = p.findIndex((x) => x.id === targetId);
      if (a < 0 || b < 0) return p;
      const n = [...p];
      const [it] = n.splice(a, 1);
      n.splice(b, 0, it);
      return n;
    });
  };

  const download = (href: string, name: string) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = name;
    a.click();
  };

  const exportPNG = async () => {
    setBusy('กำลังสร้างไฟล์ PNG...');
    await new Promise((r) => setTimeout(r, 30));
    for (let i = 0; i < pages.length; i++) {
      const c = renderPageCanvas(pages[i], cfg, dpi);
      download(c.toDataURL('image/png'), `A3-แผ่นที่-${i + 1}.png`);
      await new Promise((r) => setTimeout(r, 250));
    }
    setBusy(null);
  };

  const exportPDF = async () => {
    setBusy('กำลังสร้างไฟล์ PDF...');
    await new Promise((r) => setTimeout(r, 30));
    const pdf = new jsPDF({ orientation: cfg.orientation, unit: 'mm', format: 'a3' });
    for (let i = 0; i < pages.length; i++) {
      if (i > 0) pdf.addPage('a3', cfg.orientation);
      const c = renderPageCanvas(pages[i], cfg, dpi);
      pdf.addImage(c.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, size.w, size.h);
      await new Promise((r) => setTimeout(r, 10));
    }
    pdf.save('A3-8-photos.pdf');
    setBusy(null);
  };

  const pct = (v: number, total: number) => `${(v / total) * 100}%`;

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800">
      {/* page size for printing */}
      <style>{`@page { size: A3 ${cfg.orientation}; margin: 0; }`}</style>

      <header className="no-print border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}>
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
              </svg>
            </div>
            <div>
              <h1 className="text-lg font-semibold leading-tight">จัดรูปลงกระดาษ A3</h1>
              <p className="text-xs text-slate-500">
                {A3.w}×{A3.h} มม. • {PER_PAGE} รูปต่อแผ่น
              </p>
            </div>
          </div>
          <div className="hidden text-sm text-slate-500 sm:block">
            {photos.length > 0 && (
              <>
                รูปทั้งหมด <b className="text-slate-800">{totalPrints}</b> • <b className="text-slate-800">{pages.length}</b> แผ่น
              </>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1500px] gap-5 p-5 lg:grid-cols-[380px_1fr]">
        {/* Sidebar */}
        <aside className="no-print space-y-5 lg:sticky lg:top-5 lg:max-h-[calc(100vh-2.5rem)] lg:self-start lg:overflow-y-auto">
          {/* Upload */}
          <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">1. เลือกรูปภาพ</h2>
            <div
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
                dragOver ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 hover:border-indigo-400 hover:bg-slate-50'
              }`}
            >
              <svg viewBox="0 0 24 24" className="mb-2 h-8 w-8 text-indigo-500" fill="none" stroke="currentColor" strokeWidth={1.8}>
                <path d="M12 16V4m0 0L8 8m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <p className="text-sm font-medium text-slate-700">คลิกหรือลากรูปมาวางที่นี่</p>
              <p className="text-xs text-slate-400">เลือกได้หลายรูปพร้อมกัน (JPG, PNG)</p>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {photos.length > 0 && (
              <>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                  <span>{photos.length} รูป • ลากเพื่อสลับลำดับ</span>
                  <button
                    onClick={() => setPhotos([])}
                    className="rounded px-2 py-1 text-rose-500 hover:bg-rose-50"
                  >
                    ล้างทั้งหมด
                  </button>
                </div>
                <div className="mt-2 grid max-h-64 grid-cols-4 gap-2 overflow-y-auto pr-1">
                  {photos.map((p, i) => (
                    <div
                      key={p.id}
                      draggable
                      onDragStart={() => (dragId.current = p.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.stopPropagation();
                        onDropThumb(p.id);
                      }}
                      className="group relative aspect-square cursor-grab overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200"
                    >
                      <img src={p.url} alt={p.name} className="h-full w-full object-cover" draggable={false} />
                      <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] text-white">{i + 1}</span>
                      <div className="absolute inset-0 flex items-end justify-center gap-0.5 bg-black/50 pb-1 opacity-0 transition group-hover:opacity-100">
                        <button title="เลื่อนซ้าย" onClick={() => move(i, -1)} className="rounded bg-white/90 px-1.5 text-xs">
                          ‹
                        </button>
                        <button title="ทำสำเนา" onClick={() => duplicate(i)} className="rounded bg-white/90 px-1.5 text-xs">
                          ＋
                        </button>
                        <button title="ลบ" onClick={() => remove(p.id)} className="rounded bg-rose-500 px-1.5 text-xs text-white">
                          ✕
                        </button>
                        <button title="เลื่อนขวา" onClick={() => move(i, 1)} className="rounded bg-white/90 px-1.5 text-xs">
                          ›
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {/* Settings */}
          <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">2. ตั้งค่าหน้ากระดาษ</h2>

            <Field label="แนวกระดาษ" hint={cfg.orientation === 'portrait' ? '2 × 4' : '4 × 2'}>
              <Segmented
                value={cfg.orientation}
                onChange={(v) => set('orientation', v)}
                options={[
                  { value: 'portrait', label: 'แนวตั้ง' },
                  { value: 'landscape', label: 'แนวนอน' },
                ]}
              />
            </Field>

            <Field label="การวางรูปในช่อง">
              <Segmented
                value={cfg.fit}
                onChange={(v) => set('fit', v)}
                options={[
                  { value: 'cover', label: 'เต็มช่อง (ตัดขอบ)' },
                  { value: 'contain', label: 'เห็นทั้งรูป' },
                ]}
              />
            </Field>

            <Field label="ขอบกระดาษ">
              <Slider value={cfg.margin} onChange={(v) => set('margin', v)} min={0} max={30} />
            </Field>
            <Field label="ระยะห่างระหว่างรูป">
              <Slider value={cfg.gap} onChange={(v) => set('gap', v)} min={0} max={20} />
            </Field>
            <Field label="กรอบขาวรอบรูป">
              <Slider value={cfg.frame} onChange={(v) => set('frame', v)} min={0} max={10} />
            </Field>

            <Field label="จำนวนสำเนาต่อรูป">
              <Slider value={cfg.copies} onChange={(v) => set('copies', v)} min={1} max={8} unit="ชุด" />
            </Field>

            <Toggle checked={cfg.fillLast} onChange={(v) => set('fillLast', v)} label="เติมแผ่นสุดท้ายให้ครบ 8 รูป (ซ้ำรูป)" />
            <Toggle checked={cfg.cutlines} onChange={(v) => set('cutlines', v)} label="แสดงเส้นประสำหรับตัด" />
          </section>

          {/* Export */}
          <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">3. บันทึก / พิมพ์</h2>
            <Field label="ความละเอียดไฟล์">
              <Segmented
                value={String(dpi) as '150' | '200' | '300'}
                onChange={(v) => setDpi(Number(v))}
                options={[
                  { value: '150', label: '150 dpi' },
                  { value: '200', label: '200 dpi' },
                  { value: '300', label: '300 dpi' },
                ]}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <button
                disabled={!pages.length || !!busy}
                onClick={exportPDF}
                className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                ดาวน์โหลด PDF
              </button>
              <button
                disabled={!pages.length || !!busy}
                onClick={exportPNG}
                className="rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-slate-900 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                ดาวน์โหลด PNG
              </button>
            </div>
            <button
              disabled={!pages.length || !!busy}
              onClick={() => window.print()}
              className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              🖨️ สั่งพิมพ์ (กระดาษ A3)
            </button>
            {busy && <p className="text-center text-xs text-indigo-600">{busy}</p>}
            <p className="text-xs leading-relaxed text-slate-400">
              เวลาพิมพ์ ให้เลือกขนาดกระดาษ A3, มาตราส่วน 100% (Actual size) และปิดส่วนหัว/ท้ายกระดาษ
            </p>
          </section>
        </aside>

        {/* Preview */}
        <main className="print-area min-w-0">
          {pages.length === 0 ? (
            <div className="no-print grid min-h-[60vh] place-items-center rounded-2xl border border-dashed border-slate-300 bg-white/60 p-10 text-center">
              <div>
                <div className="mx-auto mb-4 grid h-28 w-20 grid-cols-2 gap-1 rounded bg-white p-2 shadow ring-1 ring-slate-200">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="rounded-sm bg-indigo-100" />
                  ))}
                </div>
                <h3 className="text-lg font-semibold text-slate-700">ยังไม่มีรูปภาพ</h3>
                <p className="mt-1 text-sm text-slate-500">
                  อัปโหลดรูปทางซ้าย ระบบจะจัดเรียงเป็น A3 แผ่นละ 8 รูปให้อัตโนมัติ
                </p>
                <button
                  onClick={() => fileRef.current?.click()}
                  className="mt-4 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  เลือกรูปภาพ
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-8">
              {pages.map((page, pi) => (
                <div
                  key={pi}
                  className="sheet-wrap w-full"
                  style={{ maxWidth: cfg.orientation === 'portrait' ? 640 : 960 }}
                >
                  <div className="no-print mb-2 flex items-center justify-between text-sm text-slate-500">
                    <span className="font-medium text-slate-700">
                      แผ่นที่ {pi + 1} / {pages.length}
                    </span>
                    <span>{page.filter(Boolean).length} / {PER_PAGE} รูป</span>
                  </div>
                  <div
                    className="sheet shadow-xl ring-1 ring-slate-300"
                    style={
                      {
                        aspectRatio: `${size.w} / ${size.h}`,
                        '--w': `${size.w}mm`,
                        '--h': `${size.h}mm`,
                      } as React.CSSProperties
                    }
                  >
                    {slots.map((s, si) => {
                      const p = page[si];
                      return (
                        <div
                          key={si}
                          className="absolute"
                          style={{
                            left: pct(s.x, size.w),
                            top: pct(s.y, size.h),
                            width: pct(s.w, size.w),
                            height: pct(s.h, size.h),
                            outline: cfg.cutlines ? '0.2mm dashed #9ca3af' : undefined,
                          }}
                        >
                          {p ? (
                            <img
                              src={p.url}
                              alt=""
                              className="absolute"
                              style={{
                                left: pct(cfg.frame, s.w),
                                top: pct(cfg.frame, s.h),
                                width: pct(s.w - cfg.frame * 2, s.w),
                                height: pct(s.h - cfg.frame * 2, s.h),
                                objectFit: cfg.fit,
                              }}
                            />
                          ) : (
                            <div className="no-print absolute inset-0 grid place-items-center bg-slate-50 text-xs text-slate-300">
                              ว่าง
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
