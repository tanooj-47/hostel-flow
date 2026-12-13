'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { CameraOff, RefreshCw, QrCode } from 'lucide-react';
import { Button } from './Button';
import { Input } from './Input';

interface QrScannerProps {
  onScan: (qrToken: string) => void | Promise<void>;
  isProcessing?: boolean;
  helperText?: string;
}

export function QrScanner({
  onScan,
  isProcessing = false,
  helperText = 'Align student dynamic QR pass or mess credential within the viewfinder',
}: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState<string>('');
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [scanCooldown, setScanCooldown] = useState<boolean>(false);
  const scanIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error(
          'Camera media devices not supported in this browser environment'
        );
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setIsCameraActive(true);
      }
    } catch (err: unknown) {
      console.warn('Camera access unavailable:', err);
      const message =
        err instanceof Error ? err.message : 'Unable to access video stream';
      setCameraError(message);
      setIsCameraActive(false);
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
    }
  }, []);

  // Frame scanner using BarcodeDetector API if supported
  useEffect(() => {
    if (!isCameraActive || !videoRef.current || isProcessing || scanCooldown)
      return;

    // Check if BarcodeDetector is available in window
    const hasBarcodeDetector = 'BarcodeDetector' in window;

    if (hasBarcodeDetector) {
      // @ts-expect-error - BarcodeDetector is a modern browser API
      const barcodeDetector = new window.BarcodeDetector({
        formats: ['qr_code'],
      });

      scanIntervalRef.current = setInterval(async () => {
        if (
          !videoRef.current ||
          videoRef.current.readyState < 2 ||
          isProcessing ||
          scanCooldown
        )
          return;

        try {
          const barcodes = await barcodeDetector.detect(videoRef.current);
          if (barcodes.length > 0) {
            const rawValue = barcodes[0].rawValue;
            if (rawValue && rawValue !== lastScanned) {
              setLastScanned(rawValue);
              setScanCooldown(true);
              await onScan(rawValue);
              setTimeout(() => setScanCooldown(false), 2000);
            }
          }
        } catch {
          // Ignore frame decode frame drop
        }
      }, 300);
    }

    return () => {
      if (scanIntervalRef.current) clearInterval(scanIntervalRef.current);
    };
  }, [isCameraActive, isProcessing, scanCooldown, lastScanned, onScan]);

  useEffect(() => {
    startCamera();
    return () => stopCamera();
  }, [startCamera, stopCamera]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim() || isProcessing) return;
    await onScan(manualToken.trim());
    setManualToken('');
  };

  return (
    <div className="flex flex-col space-y-4">
      <div className="relative overflow-hidden rounded-2xl border-2 border-slate-300 bg-slate-950 shadow-inner">
        {/* Camera stream view */}
        <div className="relative flex aspect-video max-h-[420px] w-full items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`h-full w-full object-cover transition-opacity duration-300 ${
              isCameraActive ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {/* Viewfinder overlay when camera active */}
          {isCameraActive && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <div className="relative h-64 w-64 rounded-2xl border-2 border-blue-400/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.65)]">
                {/* Corner markers */}
                <div className="absolute -left-1 -top-1 h-6 w-6 rounded-tl-lg border-l-4 border-t-4 border-blue-400" />
                <div className="absolute -right-1 -top-1 h-6 w-6 rounded-tr-lg border-r-4 border-t-4 border-blue-400" />
                <div className="absolute -bottom-1 -left-1 h-6 w-6 rounded-bl-lg border-b-4 border-l-4 border-blue-400" />
                <div className="absolute -bottom-1 -right-1 h-6 w-6 rounded-br-lg border-b-4 border-r-4 border-blue-400" />

                {/* Laser scan animation line */}
                <div className="absolute left-0 right-0 top-0 h-0.5 animate-pulse bg-gradient-to-r from-transparent via-blue-400 to-transparent" />
              </div>
              <p className="mt-4 text-xs font-medium text-white/90 drop-shadow">
                {isProcessing
                  ? 'Verifying cryptographic signature...'
                  : helperText}
              </p>
            </div>
          )}

          {/* Fallback / Inactive view */}
          {!isCameraActive && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center text-slate-400">
              <div className="rounded-full bg-slate-800 p-4 text-slate-300">
                <CameraOff className="h-8 w-8" />
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-200">
                Camera Feed Not Active
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                {cameraError ||
                  'Allow camera access or enter the QR pass token manually below for terminal verification.'}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4 border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                onClick={startCamera}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Retry Camera
              </Button>
            </div>
          )}
        </div>

        {/* Live scanner controls bar */}
        <div className="flex items-center justify-between border-t border-slate-800 bg-slate-900 px-4 py-2.5 text-xs text-slate-300">
          <div className="flex items-center space-x-2">
            <span
              className={`h-2 w-2 rounded-full ${
                isCameraActive ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <span className="font-medium">
              {isCameraActive ? 'Optical Lens Active' : 'Manual / Offline Mode'}
            </span>
          </div>
          {isCameraActive ? (
            <button
              onClick={stopCamera}
              className="font-medium text-slate-400 hover:text-white"
            >
              Pause Camera
            </button>
          ) : (
            <button
              onClick={startCamera}
              className="font-medium text-blue-400 hover:text-blue-300"
            >
              Turn On Camera
            </button>
          )}
        </div>
      </div>

      {/* Manual Token Verification Fallback Input */}
      <form onSubmit={handleManualSubmit} className="flex gap-2">
        <Input
          placeholder="Paste dynamic QR token (e.g. payloadBase64.sigEd25519) or barcode string..."
          value={manualToken}
          onChange={(e) => setManualToken(e.target.value)}
          leftIcon={<QrCode className="h-4 w-4" />}
          disabled={isProcessing}
        />
        <Button
          type="submit"
          variant="primary"
          isLoading={isProcessing}
          disabled={!manualToken.trim()}
        >
          Verify Pass
        </Button>
      </form>
    </div>
  );
}
