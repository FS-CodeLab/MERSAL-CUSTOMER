import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool } from 'lucide-react';

export const SignatureCanvas: React.FC<{
  value?: string;
  onChange: (dataUrl: string) => void;
  label?: string;
}> = ({ value, onChange, label = 'التوقيع الإلكتروني بإصبع اليد أو الفأرة' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(Boolean(value));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = '#0B192C';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, []);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (!hasStroke) setHasStroke(true);
  };

  const handleUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      onChange(canvas.toDataURL('image/png'));
    }
  };

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
    onChange('');
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-extrabold inline-flex items-center gap-1.5">
          <PenTool className="w-3.5 h-3.5 text-[#D4AF37]" />
          {label}
        </span>
        {hasStroke && (
          <button
            type="button"
            onClick={clear}
            className="text-[11px] font-bold text-rose-500 inline-flex items-center gap-1"
          >
            <Eraser className="w-3 h-3" />
            مسح التوقيع
          </button>
        )}
      </div>
      <div className="rounded-xl border-2 border-dashed border-[#D4AF37]/60 bg-[#FAF8F3] overflow-hidden">
        <canvas
          ref={canvasRef}
          width={520}
          height={150}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className="w-full h-[120px] touch-none cursor-crosshair block"
        />
      </div>
      <p className="text-[10px] m-muted">
        {hasStroke ? 'تم التقاط التوقيع الإلكتروني وسيُحفظ مع نسخة الاتفاقية.' : 'وقّع داخل الإطار بالأعلى لإتمام الإقرار الإلكتروني.'}
      </p>
    </div>
  );
};
