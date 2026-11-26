import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { GoogleGenAI } from "@google/genai";
import { Sparkles, Loader2, Check, X, Download, Upload, Image as ImageIcon, Eraser, Palette } from 'lucide-react';

interface ImageRefinerProps {
  currentImage: string;
  onUpdate: (newImage: string) => void;
  isDarkMode: boolean;
}

export default function ImageRefiner({ currentImage, onUpdate, isDarkMode }: ImageRefinerProps) {
  const [isRefining, setIsRefining] = useState(false);
  const [refinedImage, setRefinedImage] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; retry?: () => void } | null>(null);
  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleReferenceUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setReferenceImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const normalizeImage = async (source: string): Promise<{ base64: string; mimeType: string }> => {
    try {
      // Use fetch to get a blob, which works for both URLs and data URLs
      const response = await fetch(source);
      if (!response.ok) throw new Error(`Failed to fetch image: ${response.statusText}`);
      const blob = await response.blob();
      
      // Check if it's actually an image
      if (!blob.type.startsWith('image/')) {
        throw new Error(`Invalid file type: ${blob.type}`);
      }

      const url = URL.createObjectURL(blob);
      
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(url);
          const canvas = document.createElement('canvas');
          const maxDim = 1024;
          let width = img.width;
          let height = img.height;
          
          if (width > height) {
            if (width > maxDim) {
              height *= maxDim / width;
              width = maxDim;
            }
          } else {
            if (height > maxDim) {
              width *= maxDim / height;
              height = maxDim;
            }
          }
          
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error("Failed to get canvas context"));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          
          const normalizedDataUrl = canvas.toDataURL('image/png');
          const [header, base64] = normalizedDataUrl.split(',');
          const mimeType = header.split(':')[1].split(';')[0];
          resolve({ base64, mimeType });
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error("Failed to load image into processor. The file might be corrupted."));
        };
        img.src = url;
      });
    } catch (err: any) {
      console.error("Normalization error:", err);
      throw new Error(`Image processing failed: ${err.message || 'Unknown error'}`);
    }
  };

  const refineImage = async (mode: 'smile' | 'reference' | 'background' | 'brownBlazer' | 'necklace') => {
    setIsRefining(true);
    setError(null);
    try {
      // 1. Get and normalize current image
      const normalized = await normalizeImage(currentImage);
      const base64Data = normalized.base64;
      const mimeType = normalized.mimeType;

      // 2. Initialize Gemini
      const apiKey = (window as any).process?.env?.GEMINI_API_KEY || (import.meta as any).env?.VITE_GEMINI_API_KEY;
      
      if (!apiKey) {
        throw new Error("Gemini API Key not found. Please ensure it is set in the environment.");
      }

      const ai = new GoogleGenAI({ apiKey });
      
      // 3. Prepare parts for Gemini
      const parts: any[] = [
        {
          inlineData: {
            data: base64Data,
            mimeType: mimeType,
          },
        }
      ];

      let prompt = "";
      if (mode === 'smile') {
        prompt = "Refine the person's smile in this headshot to look more subtle, friendly, and human. Keep the rest of the image exactly the same, including the background transparency and overall composition.";
      } else if (mode === 'reference' && referenceImage) {
        const normalizedRef = await normalizeImage(referenceImage);
        parts.push({
          inlineData: {
            data: normalizedRef.base64,
            mimeType: normalizedRef.mimeType,
          },
        });
        prompt = "Refine the face in the first image to look exactly like the face in the second image, including the smile, expression, and facial features. DO NOT change the outfit, hair style, or pose from the first image. The goal is to transplant the facial features and expression from the second image onto the person in the first image while maintaining the professional outfit and transparent background of the first image.";
      } else if (mode === 'background') {
        prompt = "Remove the background from this image and make it perfectly transparent. Ensure the edges of the person are clean and professional. Keep the person's face, hair, and outfit exactly as they are.";
      } else if (mode === 'brownBlazer') {
        prompt = "Change the color of the person's blazer to a professional, elegant brown. Also, remove the white background and make it perfectly transparent. Keep the person's face, smile, and hair exactly as they are in this current version. The result should be a high-quality headshot with a brown blazer on a transparent background.";
      } else if (mode === 'necklace') {
        prompt = "Remove the white background and make it perfectly transparent. Also, add a beautiful, elegant, and professional gold necklace to the person's neck. AND change the color of the blazer to a professional, elegant brown. Ensure the necklace looks natural and fits the professional outfit. Keep the person's face, smile, and hair exactly as they are.";
      }

      // Add the prompt to parts
      parts.push({ text: prompt });

      // 4. Call Gemini
      const result = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: { parts },
        config: {
          systemInstruction: "You are a professional photo editor. You specialize in high-end headshot retouching, color correction, and background removal. Your goal is to provide clean, professional results that maintain the subject's identity while accurately changing clothing colors or removing backgrounds.",
        }
      });

      // 5. Extract the result
      let newImageBase64 = '';
      let textResponse = '';
      for (const part of result.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          newImageBase64 = part.inlineData.data;
          break;
        } else if (part.text) {
          textResponse += part.text;
        }
      }

      if (newImageBase64) {
        setRefinedImage(`data:image/png;base64,${newImageBase64}`);
      } else {
        throw new Error(textResponse || "Failed to generate a refined image. Please try again.");
      }
    } catch (err: any) {
      console.error("Refinement error:", err);
      
      let errorMessage = "An unexpected error occurred.";
      const errString = typeof err === 'string' ? err : (err.message || JSON.stringify(err));
      
      if (errString.includes("429") || errString.includes("RESOURCE_EXHAUSTED") || errString.includes("quota")) {
        errorMessage = "The AI is currently busy (Rate Limit Exceeded). Please wait a minute and try again.";
        setError({ 
          message: errorMessage, 
          retry: () => refineImage(mode) 
        });
      } else {
        errorMessage = errString || errorMessage;
        setError({ message: errorMessage });
      }
    } finally {
      setIsRefining(false);
    }
  };

  const handleDownload = () => {
    if (!refinedImage) return;
    
    // Create a temporary link element
    const link = document.createElement('a');
    link.href = refinedImage;
    link.download = 'miracle-refined-headshot.png';
    
    // Append to body, click, and remove (required for some browsers/iframes)
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleApply = () => {
    if (refinedImage) {
      onUpdate(refinedImage);
      setRefinedImage(null);
      setReferenceImage(null);
    }
  };

  const handleCancel = () => {
    setRefinedImage(null);
    setError(null);
  };

  return (
    <div className="absolute bottom-4 right-4 z-10 flex flex-col gap-2 items-end">
      {!refinedImage && !isRefining && (
        <div className="flex flex-col gap-2 items-end">
          {referenceImage && (
            <div className={`p-2 rounded-lg border shadow-lg mb-2 ${isDarkMode ? 'bg-navy border-white/20' : 'bg-white border-navy/10'}`}>
              <div className="flex items-center justify-between gap-4 mb-2">
                <span className={`text-[10px] font-bold uppercase tracking-widest opacity-60 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Reference Loaded</span>
                <button onClick={() => setReferenceImage(null)} className="text-red-500 hover:text-red-600">
                  <X className="w-3 h-3" />
                </button>
              </div>
              <img src={referenceImage} alt="Reference" className="w-20 h-20 object-cover rounded border border-white/10" />
            </div>
          )}
          
          <div className="flex gap-2">
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleReferenceUpload} 
              className="hidden" 
              accept="image/*"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest shadow-lg transition-all hover:scale-105 active:scale-95 ${
                isDarkMode ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-navy/5 text-navy hover:bg-navy/10'
              }`}
              title="Upload reference photo"
            >
              <Upload className="w-3 h-3" />
              {referenceImage ? 'Change Ref' : 'Add Ref'}
            </button>

            {referenceImage ? (
              <button
                onClick={() => refineImage('reference')}
                className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest shadow-lg transition-all hover:scale-105 active:scale-95 bg-gradient-to-r from-purple-500 to-blue-500 text-white`}
              >
                <Sparkles className="w-3 h-3" />
                Apply Face from Ref
              </button>
            ) : (
              <>
                <button
                  onClick={() => refineImage('smile')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest shadow-lg transition-all hover:scale-105 active:scale-95 ${
                    isDarkMode ? 'bg-white text-navy hover:bg-white/90' : 'bg-navy text-white hover:bg-navy-light'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  Refine Smile
                </button>
                <button
                  onClick={() => refineImage('brownBlazer')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest shadow-lg transition-all hover:scale-105 active:scale-95 ${
                    isDarkMode ? 'bg-amber-800 text-white hover:bg-amber-900' : 'bg-amber-800 text-white hover:bg-amber-900'
                  }`}
                  title="Change Blazer to Brown & Clear BG"
                >
                  <Palette className="w-3 h-3" />
                  Brown Blazer
                </button>
                <button
                  onClick={() => refineImage('necklace')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest shadow-lg transition-all hover:scale-105 active:scale-95 ${
                    isDarkMode ? 'bg-yellow-600 text-white hover:bg-yellow-700' : 'bg-yellow-600 text-white hover:bg-yellow-700'
                  }`}
                  title="Add Necklace, Brown Blazer & Clear BG"
                >
                  <Sparkles className="w-3 h-3" />
                  Add Necklace + Brown Blazer
                </button>
                <button
                  onClick={() => refineImage('background')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest shadow-lg transition-all hover:scale-105 active:scale-95 ${
                    isDarkMode ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-navy/5 text-navy hover:bg-navy/10'
                  }`}
                  title="Remove Background"
                >
                  <Eraser className="w-3 h-3" />
                  Clear BG
                </button>
                <button
                  onClick={() => {
                    // Custom prompt for restoring background while keeping smile
                    const restoreBg = async () => {
                      setIsRefining(true);
                      setError(null);
                      try {
                        const normalized = await normalizeImage(currentImage);

                        const apiKey = (window as any).process?.env?.GEMINI_API_KEY || (import.meta as any).env?.VITE_GEMINI_API_KEY;
                        if (!apiKey) throw new Error("Gemini API Key not found.");
                        const ai = new GoogleGenAI({ apiKey });
                        const result = await ai.models.generateContent({
                          model: 'gemini-2.5-flash-image',
                          contents: { parts: [
                            { inlineData: { data: normalized.base64, mimeType: normalized.mimeType } },
                            { text: "Restore the original clean white background to this image. Keep the person's face, smile, and expression exactly as they are in this current version. DO NOT change the smile or facial features. Just put the subject back onto a professional, clean white background." }
                          ] },
                          config: { systemInstruction: "You are a professional photo editor. Your task is to restore a clean white background to a headshot while preserving the subject's current facial expression and smile perfectly." }
                        });
                        let newImageBase64 = '';
                        for (const part of result.candidates?.[0]?.content?.parts || []) {
                          if (part.inlineData) { newImageBase64 = part.inlineData.data; break; }
                        }
                        if (newImageBase64) setRefinedImage(`data:image/png;base64,${newImageBase64}`);
                        else throw new Error("Failed to restore background.");
                      } catch (err: any) {
                        console.error("Restore BG error:", err);
                        let errorMessage = "An error occurred.";
                        const errString = typeof err === 'string' ? err : (err.message || JSON.stringify(err));
                        
                        if (errString.includes("429") || errString.includes("RESOURCE_EXHAUSTED") || errString.includes("quota")) {
                          errorMessage = "The AI is currently busy (Rate Limit Exceeded). Please wait a minute and try again.";
                          setError({ 
                            message: errorMessage, 
                            retry: () => restoreBg() 
                          });
                        } else {
                          errorMessage = errString || errorMessage;
                          setError({ message: errorMessage });
                        }
                      } finally {
                        setIsRefining(false);
                      }
                    };
                    restoreBg();
                  }}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest shadow-lg transition-all hover:scale-105 active:scale-95 ${
                    isDarkMode ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-navy/5 text-navy hover:bg-navy/10'
                  }`}
                >
                  <ImageIcon className="w-3 h-3" />
                  Restore BG
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {isRefining && (
        <div className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest shadow-lg ${
          isDarkMode ? 'bg-white/10 text-white' : 'bg-navy/5 text-navy'
        }`}>
          <Loader2 className="w-3 h-3 animate-spin" />
          Refining Image...
        </div>
      )}

      {refinedImage && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 md:p-20 bg-navy/80 backdrop-blur-xl animate-in fade-in duration-300 pointer-events-auto">
          <div className="relative w-full max-w-lg flex flex-col gap-6 items-center">
            {/* Close button for the whole overlay */}
            <button 
              onClick={handleCancel}
              className="absolute -top-12 right-0 text-white/60 hover:text-white flex items-center gap-2 text-xs font-bold uppercase tracking-widest transition-colors"
            >
              <X className="w-4 h-4" />
              Close Preview
            </button>

            {/* The Image Preview */}
            <div className="relative w-full aspect-[3/4] shadow-2xl rounded-2xl overflow-hidden border border-white/20 bg-black/40">
              <img 
                src={refinedImage} 
                alt="Refined Preview" 
                className="w-full h-full object-contain"
                onError={() => setError({ message: "The refined image failed to load. Please try again." })}
              />
              <div className="absolute top-4 left-4 bg-green-500 text-white px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest shadow-lg">
                Refined Version
              </div>
            </div>

            {/* Controls */}
            <div className={`w-full p-6 rounded-2xl shadow-2xl border flex flex-col gap-4 ${
              isDarkMode ? 'bg-navy border-white/20' : 'bg-white border-navy/10'
            }`}>
              <div className="flex flex-col gap-1">
                <p className={`text-xs font-bold uppercase tracking-widest ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                  Preview Refined Result
                </p>
                <p className={`text-[10px] opacity-60 ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                  Your headshot has been updated with the requested refinements.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <button
                  onClick={handleApply}
                  className="w-full flex items-center justify-center gap-2 px-6 py-4 rounded-xl bg-green-500 text-white text-sm font-bold uppercase tracking-widest hover:bg-green-600 transition-all shadow-lg hover:scale-[1.02] active:scale-[0.98]"
                >
                  <Check className="w-5 h-5" />
                  Apply Changes to Portfolio
                </button>
                
                <div className="flex gap-3">
                  <button
                    onClick={handleDownload}
                    className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-bold uppercase tracking-widest transition-all shadow-md hover:scale-[1.02] active:scale-[0.98] ${
                      isDarkMode ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-navy/5 text-navy hover:bg-navy/10'
                    }`}
                  >
                    <Download className="w-4 h-4" />
                    Download PNG
                  </button>
                  <button
                    onClick={handleCancel}
                    className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-bold uppercase tracking-widest transition-all shadow-md hover:scale-[1.02] active:scale-[0.98] ${
                      isDarkMode ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-navy/5 text-navy hover:bg-navy/10'
                    }`}
                  >
                    <X className="w-4 h-4" />
                    Discard
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {error && (
        <div className="fixed bottom-8 right-8 z-[10000] max-w-xs bg-red-500 text-white p-4 rounded-xl shadow-2xl animate-in fade-in slide-in-from-bottom-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-4">
              <p className="text-xs font-bold uppercase tracking-widest leading-relaxed">
                {error.message}
              </p>
              <button onClick={() => setError(null)} className="text-white/60 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error.retry && (
              <button 
                onClick={() => {
                  setError(null);
                  error.retry?.();
                }}
                className="w-full py-2 bg-white/20 hover:bg-white/30 text-white text-[10px] font-bold uppercase tracking-widest rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <Sparkles className="w-3 h-3" />
                Try Again Now
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
