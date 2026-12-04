import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, X } from 'lucide-react';
import { lookupBarcode, type BarcodeProductInfo } from '../../lib/inventoryUtils';

interface BarcodeScannerModalProps {
  onClose: () => void;
  onDetected: (barcode: string, product: BarcodeProductInfo | null) => void;
}

export function BarcodeScannerModal({ onClose, onDetected }: BarcodeScannerModalProps) {
  const [error, setError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const handledRef = useRef(false);

  useEffect(() => {
    const elementId = 'barcode-reader-region';
    const scanner = new Html5Qrcode(elementId);
    scannerRef.current = scanner;

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 150 } },
        async (decodedText) => {
          if (handledRef.current) return;
          handledRef.current = true;
          setLookingUp(true);
          try {
            await scanner.stop();
          } catch {
            // ignore stop errors
          }
          const product = await lookupBarcode(decodedText);
          onDetected(decodedText, product);
        },
        () => {
          // ignore per-frame decode misses
        },
      )
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Unable to access camera';
        setError(`${msg}. Make sure camera permissions are granted (HTTPS or localhost).`);
      });

    return () => {
      if (scanner.isScanning) {
        void scanner.stop().catch(() => {});
      }
    };
  }, [onDetected]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/75 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-slate-700" />
            <h3 className="text-base font-bold text-slate-900">Scan Barcode</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl bg-slate-950">
            <div id="barcode-reader-region" className="w-full" />
          </div>
        )}

        <p className="mt-3 text-center text-xs text-slate-500">
          {lookingUp
            ? 'Barcode found! Looking up product details…'
            : 'Point your camera at a product barcode (EAN/UPC).'}
        </p>
      </div>
    </div>
  );
}
