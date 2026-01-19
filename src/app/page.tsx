"use client";
import { useState, useRef, useCallback, useEffect } from "react";
import Cropper from "react-easy-crop";
import jsPDF from "jspdf";
import { 
  FiUpload, FiDownload, FiTrash2, FiCrop, FiEye, FiX, 
  FiImage, FiFile, FiGrid, FiType, FiRotateCw, FiRotateCcw,
  FiMenu, FiEdit2, FiPlus, FiLock, FiUnlock, FiZoomIn, 
  FiZoomOut, FiMaximize2, FiMinimize2, FiMove, FiMinimize,
  FiMaximize, FiChevronLeft, FiChevronRight, FiChevronUp, FiChevronDown
} from "react-icons/fi";
import { TbResize, TbGridDots, TbHandMove } from "react-icons/tb";

type Area = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type ImageData = {
  id: number;
  url: string;
  width: number;
  height: number;
  x: number;
  y: number;
  rotation: number;
  originalWidth: number;
  originalHeight: number;
};

type TextData = {
  id: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  color: string;
  fontFamily: string;
  rotation: number;
};

type PaperSize = {
  name: string;
  width: number;
  height: number;
  unit: "mm" | "in";
};

const PAPER_SIZES: Record<string, PaperSize> = {
  a4: { name: "A4", width: 210, height: 297, unit: "mm" },
  a3: { name: "A3", width: 297, height: 420, unit: "mm" },
  letter: { name: "Letter", width: 216, height: 279, unit: "mm" },
  legal: { name: "Legal", width: 216, height: 356, unit: "mm" },
  a5: { name: "A5", width: 148, height: 210, unit: "mm" },
};

// Convert mm to pixels (1mm = 3.78px at 96 DPI)
const mmToPx = (mm: number) => Math.round(mm * 3.78);
const GRID_SIZE = 20; // Grid size in pixels
const SNAP_THRESHOLD = 10; // Snap threshold in pixels

export default function ImageEditor() {
  // Paper size state
  const [paperSize, setPaperSize] = useState<keyof typeof PAPER_SIZES>("a4");
  const [canvasSize, setCanvasSize] = useState({ width: mmToPx(210), height: mmToPx(297) });
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [canvasScale, setCanvasScale] = useState(1);
  const [canvasOffset, setCanvasOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [isClient, setIsClient] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showMobileControls, setShowMobileControls] = useState(true);
  
  const [images, setImages] = useState<ImageData[]>([]);
  const [texts, setTexts] = useState<TextData[]>([]);
  const [selected, setSelected] = useState<{type: 'image', data: ImageData} | {type: 'text', data: TextData} | null>(null);
  const [cropMode, setCropMode] = useState(false);
  const [resizeMode, setResizeMode] = useState(false);
  const [textMode, setTextMode] = useState(false);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedArea, setCroppedArea] = useState<Area | null>(null);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  
  const pdfRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const mainContainerRef = useRef<HTMLDivElement>(null);
  
  // Track drag start position
  const dragStartRef = useRef({ x: 0, y: 0, objX: 0, objY: 0, dragging: false, type: '' as 'image' | 'text' });
  // Track resize start state
  const resizeStartRef = useRef({ width: 0, height: 0, x: 0, y: 0 });
  // Track pan start state
  const panStartRef = useRef({ x: 0, y: 0, offsetX: 0, offsetY: 0 });

  // Set client flag on mount
  useEffect(() => {
    setIsClient(true);
  }, []);

  // Update canvas size when paper size changes
  useEffect(() => {
    const size = PAPER_SIZES[paperSize];
    const width = mmToPx(size.width);
    const height = mmToPx(size.height);
    setCanvasSize({ width, height });
    
    setImages(prev => prev.map(img => ({
      ...img,
      x: Math.min(img.x, width - img.width),
      y: Math.min(img.y, height - img.height)
    })));
    
    setTexts(prev => prev.map(text => ({
      ...text,
      x: Math.min(text.x, width - text.width),
      y: Math.min(text.y, height - text.height)
    })));
    
    // Reset scale and offset for new canvas size
    setCanvasScale(1);
    setCanvasOffset({ x: 0, y: 0 });
  }, [paperSize]);

  // Auto-zoom and handle fullscreen on mobile
  useEffect(() => {
    if (!isClient) return;

    const updateScaleForMobile = () => {
      if (window.innerWidth < 768) { // Mobile devices
        const containerWidth = window.innerWidth - 32; // Account for padding
        const scale = Math.min(0.7, containerWidth / canvasSize.width);
        setCanvasScale(scale);
        
        // Center the canvas
        const containerHeight = window.innerHeight - 200; // Account for header/footer
        const scaleY = Math.min(0.7, containerHeight / canvasSize.height);
        const finalScale = Math.min(scale, scaleY);
        setCanvasScale(finalScale);
        
        // Center offset
        const offsetX = Math.max(0, (containerWidth - canvasSize.width * finalScale) / 2) / finalScale;
        const offsetY = Math.max(0, (containerHeight - canvasSize.height * finalScale) / 2) / finalScale;
        setCanvasOffset({ x: offsetX, y: offsetY });
      } else {
        setCanvasScale(1);
        setCanvasOffset({ x: 0, y: 0 });
      }
    };

    updateScaleForMobile();
    window.addEventListener('resize', updateScaleForMobile);
    return () => window.removeEventListener('resize', updateScaleForMobile);
  }, [canvasSize.width, canvasSize.height, isClient]);

  // Handle fullscreen
  const toggleFullscreen = () => {
    if (!mainContainerRef.current) return;
    
    if (!isFullscreen) {
      if (mainContainerRef.current.requestFullscreen) {
        mainContainerRef.current.requestFullscreen();
      } else if ((mainContainerRef.current as any).webkitRequestFullscreen) {
        (mainContainerRef.current as any).webkitRequestFullscreen();
      } else if ((mainContainerRef.current as any).msRequestFullscreen) {
        (mainContainerRef.current as any).msRequestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      } else if ((document as any).webkitExitFullscreen) {
        (document as any).webkitExitFullscreen();
      } else if ((document as any).msExitFullscreen) {
        (document as any).msExitFullscreen();
      }
    }
  };

  // Listen for fullscreen changes
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('msfullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('msfullscreenchange', handleFullscreenChange);
    };
  }, []);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const files = Array.from(e.target.files);
    const imgs: ImageData[] = files.map((file, index) => {
      // Calculate position based on current viewport
      let viewportX = 100;
      let viewportY = 100;
      
      if (isClient) {
        const containerRect = canvasContainerRef.current?.getBoundingClientRect();
        if (containerRect) {
          // Calculate position relative to canvas center
          const centerX = (containerRect.width / 2 - canvasOffset.x * canvasScale) / canvasScale;
          const centerY = (containerRect.height / 2 - canvasOffset.y * canvasScale) / canvasScale;
          viewportX = centerX;
          viewportY = centerY;
        }
      }
      
      return {
        id: Date.now() + index,
        url: URL.createObjectURL(file),
        width: 180,
        height: 180,
        x: Math.max(0, Math.min(canvasSize.width - 180, viewportX - 90)),
        y: Math.max(0, Math.min(canvasSize.height - 180, viewportY - 90)),
        rotation: 0,
        originalWidth: 180,
        originalHeight: 180,
      };
    });
    setImages(prev => [...prev, ...imgs]);
    // Reset file input to allow uploading same file again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const triggerFileUpload = () => {
    fileInputRef.current?.click();
  };

  const addText = () => {
    // Calculate position based on current viewport
    let viewportX = 100;
    let viewportY = 100;
    
    if (isClient) {
      const containerRect = canvasContainerRef.current?.getBoundingClientRect();
      if (containerRect) {
        // Calculate position relative to canvas center
        const centerX = (containerRect.width / 2 - canvasOffset.x * canvasScale) / canvasScale;
        const centerY = (containerRect.height / 2 - canvasOffset.y * canvasScale) / canvasScale;
        viewportX = centerX;
        viewportY = centerY;
      }
    }
    
    const newText: TextData = {
      id: Date.now(),
      text: "Double click to edit",
      x: Math.max(0, Math.min(canvasSize.width - 200, viewportX - 100)),
      y: Math.max(0, Math.min(canvasSize.height - 40, viewportY - 20)),
      width: 200,
      height: 40,
      fontSize: 16,
      color: "#ffffff",
      fontFamily: "Arial, sans-serif",
      rotation: 0
    };
    setTexts(prev => [...prev, newText]);
    setSelected({ type: 'text', data: newText });
    setTextMode(true);
    
    // Focus text input after a delay
    setTimeout(() => {
      textInputRef.current?.focus();
      textInputRef.current?.select();
    }, 100);
  };

  const onCropComplete = useCallback((croppedArea: any, croppedAreaPixels: any) => {
    setCroppedArea(croppedAreaPixels);
  }, []);

  const applyCrop = useCallback(async () => {
    if (!selected || selected.type !== 'image' || !croppedArea) return;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const image = new window.Image();
    image.crossOrigin = 'anonymous';
    
    image.src = selected.data.url;
    await new Promise((resolve) => {
      image.onload = resolve;
    });

    canvas.width = croppedArea.width;
    canvas.height = croppedArea.height;
    
    if (ctx) {
      ctx.drawImage(
        image,
        croppedArea.x,
        croppedArea.y,
        croppedArea.width,
        croppedArea.height,
        0,
        0,
        croppedArea.width,
        croppedArea.height
      );
    }

    const croppedUrl = canvas.toDataURL('image/jpeg');
    
    setImages(prev => prev.map(img =>
      img.id === selected.data.id
        ? {
            ...img,
            url: croppedUrl,
            width: croppedArea.width,
            height: croppedArea.height,
            originalWidth: croppedArea.width,
            originalHeight: croppedArea.height
          }
        : img
    ));
    
    setCropMode(false);
    setSelected(null);
  }, [selected, croppedArea]);

  const snapToGridPosition = (x: number, y: number) => {
    if (!snapToGrid) return { x, y };
    
    const gridX = Math.round(x / GRID_SIZE) * GRID_SIZE;
    const gridY = Math.round(y / GRID_SIZE) * GRID_SIZE;
    
    if (Math.abs(x - gridX) < SNAP_THRESHOLD && Math.abs(y - gridY) < SNAP_THRESHOLD) {
      return { x: gridX, y: gridY };
    }
    return { x, y };
  };

  // Enhanced panning functionality with boundaries
  const startPan = (e: React.MouseEvent | React.TouchEvent) => {
    if (resizeMode || cropMode || selected) return;
    
    e.preventDefault();
    e.stopPropagation();
    
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    
    setIsPanning(true);
    panStartRef.current = {
      x: clientX,
      y: clientY,
      offsetX: canvasOffset.x,
      offsetY: canvasOffset.y
    };

    const onMove = (moveEvent: MouseEvent | TouchEvent) => {
      if (!isPanning) return;
      
      const clientX = 'touches' in moveEvent ? moveEvent.touches[0].clientX : (moveEvent as MouseEvent).clientX;
      const clientY = 'touches' in moveEvent ? moveEvent.touches[0].clientY : (moveEvent as MouseEvent).clientY;
      
      const deltaX = (clientX - panStartRef.current.x) / canvasScale;
      const deltaY = (clientY - panStartRef.current.y) / canvasScale;
      
      // Calculate max offset based on canvas size and container size
      const containerWidth = canvasContainerRef.current?.clientWidth || window.innerWidth;
      const containerHeight = canvasContainerRef.current?.clientHeight || window.innerHeight;
      
      const maxOffsetX = Math.max(0, canvasSize.width - (containerWidth / canvasScale));
      const maxOffsetY = Math.max(0, canvasSize.height - (containerHeight / canvasScale));
      
      const newOffsetX = Math.max(-maxOffsetX, Math.min(0, panStartRef.current.offsetX - deltaX));
      const newOffsetY = Math.max(-maxOffsetY, Math.min(0, panStartRef.current.offsetY - deltaY));
      
      setCanvasOffset({ x: newOffsetX, y: newOffsetY });
    };

    const onEnd = () => {
      setIsPanning(false);
      window.removeEventListener('mousemove', onMove as EventListener);
      window.removeEventListener('touchmove', onMove as EventListener);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchend', onEnd);
    };

    window.addEventListener('mousemove', onMove as EventListener);
    window.addEventListener('touchmove', onMove as EventListener);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchend', onEnd);
  };

  // Enhanced zoom with proper boundary handling
  const zoomIn = () => {
    const newScale = Math.min(3, canvasScale + 0.2);
    const containerWidth = canvasContainerRef.current?.clientWidth || window.innerWidth;
    const containerHeight = canvasContainerRef.current?.clientHeight || window.innerHeight;
    
    // Calculate new offset to keep center point
    const scaleRatio = newScale / canvasScale;
    const centerX = containerWidth / 2 / canvasScale - canvasOffset.x;
    const centerY = containerHeight / 2 / canvasScale - canvasOffset.y;
    
    const newOffsetX = -centerX + containerWidth / 2 / newScale;
    const newOffsetY = -centerY + containerHeight / 2 / newScale;
    
    // Clamp offset to boundaries
    const maxOffsetX = Math.max(0, canvasSize.width - (containerWidth / newScale));
    const maxOffsetY = Math.max(0, canvasSize.height - (containerHeight / newScale));
    
    setCanvasScale(newScale);
    setCanvasOffset({
      x: Math.max(-maxOffsetX, Math.min(0, newOffsetX)),
      y: Math.max(-maxOffsetY, Math.min(0, newOffsetY))
    });
  };

  const zoomOut = () => {
    const newScale = Math.max(0.1, canvasScale - 0.2);
    const containerWidth = canvasContainerRef.current?.clientWidth || window.innerWidth;
    const containerHeight = canvasContainerRef.current?.clientHeight || window.innerHeight;
    
    // Calculate new offset to keep center point
    const scaleRatio = newScale / canvasScale;
    const centerX = containerWidth / 2 / canvasScale - canvasOffset.x;
    const centerY = containerHeight / 2 / canvasScale - canvasOffset.y;
    
    const newOffsetX = -centerX + containerWidth / 2 / newScale;
    const newOffsetY = -centerY + containerHeight / 2 / newScale;
    
    // Clamp offset to boundaries
    const maxOffsetX = Math.max(0, canvasSize.width - (containerWidth / newScale));
    const maxOffsetY = Math.max(0, canvasSize.height - (containerHeight / newScale));
    
    setCanvasScale(newScale);
    setCanvasOffset({
      x: Math.max(-maxOffsetX, Math.min(0, newOffsetX)),
      y: Math.max(-maxOffsetY, Math.min(0, newOffsetY))
    });
  };

  const resetView = () => {
    const containerWidth = canvasContainerRef.current?.clientWidth || window.innerWidth;
    const containerHeight = canvasContainerRef.current?.clientHeight || window.innerHeight;
    
    // Calculate scale to fit canvas in viewport
    const scaleX = containerWidth / canvasSize.width;
    const scaleY = containerHeight / canvasSize.height;
    const newScale = Math.min(1, Math.min(scaleX, scaleY) * 0.9);
    
    // Center the canvas
    const newOffsetX = Math.max(0, (containerWidth - canvasSize.width * newScale) / 2) / newScale;
    const newOffsetY = Math.max(0, (containerHeight - canvasSize.height * newScale) / 2) / newScale;
    
    setCanvasScale(newScale);
    setCanvasOffset({ x: -newOffsetX, y: -newOffsetY });
  };

  // Navigation controls for mobile
  const panCanvas = (direction: 'left' | 'right' | 'up' | 'down') => {
    const step = 50 / canvasScale; // Move 50px at current scale
    
    setCanvasOffset(prev => {
      const containerWidth = canvasContainerRef.current?.clientWidth || window.innerWidth;
      const containerHeight = canvasContainerRef.current?.clientHeight || window.innerHeight;
      
      const maxOffsetX = Math.max(0, canvasSize.width - (containerWidth / canvasScale));
      const maxOffsetY = Math.max(0, canvasSize.height - (containerHeight / canvasScale));
      
      let newX = prev.x;
      let newY = prev.y;
      
      switch (direction) {
        case 'left':
          newX = Math.min(0, prev.x + step);
          break;
        case 'right':
          newX = Math.max(-maxOffsetX, prev.x - step);
          break;
        case 'up':
          newY = Math.min(0, prev.y + step);
          break;
        case 'down':
          newY = Math.max(-maxOffsetY, prev.y - step);
          break;
      }
      
      return { x: newX, y: newY };
    });
  };

  // Mobile-optimized zoom controls
  const handleZoom = (newScale: number) => {
    const containerWidth = canvasContainerRef.current?.clientWidth || window.innerWidth;
    const containerHeight = canvasContainerRef.current?.clientHeight || window.innerHeight;
    
    // Keep current center position
    const centerX = containerWidth / 2 / canvasScale - canvasOffset.x;
    const centerY = containerHeight / 2 / canvasScale - canvasOffset.y;
    
    const newOffsetX = -centerX + containerWidth / 2 / newScale;
    const newOffsetY = -centerY + containerHeight / 2 / newScale;
    
    // Clamp to boundaries
    const maxOffsetX = Math.max(0, canvasSize.width - (containerWidth / newScale));
    const maxOffsetY = Math.max(0, canvasSize.height - (containerHeight / newScale));
    
    setCanvasScale(newScale);
    setCanvasOffset({
      x: Math.max(-maxOffsetX, Math.min(0, newOffsetX)),
      y: Math.max(-maxOffsetY, Math.min(0, newOffsetY))
    });
  };

  const handleMouseDown = (type: 'image' | 'text', id: number, e: React.MouseEvent) => {
    if (resizeMode || cropMode) return;
    
    e.preventDefault();
    e.stopPropagation();
    
    let obj;
    if (type === 'image') {
      obj = images.find(img => img.id === id);
    } else {
      obj = texts.find(text => text.id === id);
    }
    
    if (!obj) return;
    
    // Fix TypeScript issue with setSelected
    if (type === 'image') {
      setSelected({ type: 'image', data: obj as ImageData });
    } else {
      setSelected({ type: 'text', data: obj as TextData });
    }
    
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      objX: obj.x,
      objY: obj.y,
      dragging: true,
      type
    };

    const onMouseMove = (moveEvent: MouseEvent) => {
      if (!dragStartRef.current.dragging) return;
      
      const deltaX = moveEvent.clientX - dragStartRef.current.x;
      const deltaY = moveEvent.clientY - dragStartRef.current.y;
      
      const newX = dragStartRef.current.objX + (deltaX / canvasScale);
      const newY = dragStartRef.current.objY + (deltaY / canvasScale);
      const snapped = snapToGridPosition(newX, newY);
      
      if (dragStartRef.current.type === 'image') {
        setImages(prev => prev.map(img => 
          img.id === id 
            ? {
                ...img,
                x: Math.max(0, Math.min(canvasSize.width - img.width, snapped.x)),
                y: Math.max(0, Math.min(canvasSize.height - img.height, snapped.y))
              }
            : img
        ));
      } else {
        setTexts(prev => prev.map(text => 
          text.id === id 
            ? {
                ...text,
                x: Math.max(0, Math.min(canvasSize.width - text.width, snapped.x)),
                y: Math.max(0, Math.min(canvasSize.height - text.height, snapped.y))
              }
            : text
        ));
      }
    };

    const onMouseUp = () => {
      dragStartRef.current.dragging = false;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleTouchStart = (type: 'image' | 'text', id: number, e: React.TouchEvent) => {
    if (resizeMode || cropMode) return;
    
    e.preventDefault();
    e.stopPropagation();
    
    let obj;
    if (type === 'image') {
      obj = images.find(img => img.id === id);
    } else {
      obj = texts.find(text => text.id === id);
    }
    
    if (!obj) return;
    
    if (type === 'image') {
      setSelected({ type: 'image', data: obj as ImageData });
    } else {
      setSelected({ type: 'text', data: obj as TextData });
    }
    
    const touch = e.touches[0];
    dragStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      objX: obj.x,
      objY: obj.y,
      dragging: true,
      type
    };

    const onTouchMove = (moveEvent: TouchEvent) => {
      if (!dragStartRef.current.dragging) return;
      
      const touch = moveEvent.touches[0];
      const deltaX = touch.clientX - dragStartRef.current.x;
      const deltaY = touch.clientY - dragStartRef.current.y;
      
      const newX = dragStartRef.current.objX + (deltaX / canvasScale);
      const newY = dragStartRef.current.objY + (deltaY / canvasScale);
      const snapped = snapToGridPosition(newX, newY);
      
      if (dragStartRef.current.type === 'image') {
        setImages(prev => prev.map(img => 
          img.id === id 
            ? {
                ...img,
                x: Math.max(0, Math.min(canvasSize.width - img.width, snapped.x)),
                y: Math.max(0, Math.min(canvasSize.height - img.height, snapped.y))
              }
            : img
        ));
      } else {
        setTexts(prev => prev.map(text => 
          text.id === id 
            ? {
                ...text,
                x: Math.max(0, Math.min(canvasSize.width - text.width, snapped.x)),
                y: Math.max(0, Math.min(canvasSize.height - text.height, snapped.y))
              }
            : text
        ));
      }
    };

    const onTouchEnd = () => {
      dragStartRef.current.dragging = false;
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };

    window.addEventListener('touchmove', onTouchMove);
    window.addEventListener('touchend', onTouchEnd);
  };

  const startResize = (type: 'image' | 'text', id: number, handle: string, e: React.MouseEvent) => {
    e.stopPropagation();
    
    let obj;
    if (type === 'image') {
      obj = images.find(img => img.id === id);
    } else {
      obj = texts.find(text => text.id === id);
    }
    
    if (!obj) return;

    resizeStartRef.current = {
      width: obj.width,
      height: obj.height,
      x: obj.x,
      y: obj.y
    };

    const startX = e.clientX;
    const startY = e.clientY;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = (moveEvent.clientX - startX) / canvasScale;
      const deltaY = (moveEvent.clientY - startY) / canvasScale;
      
      if (type === 'image') {
        setImages(prev => prev.map(img => {
          if (img.id !== id) return img;

          const minSize = 40;
          let newWidth = resizeStartRef.current.width;
          let newHeight = resizeStartRef.current.height;
          let newX = resizeStartRef.current.x;
          let newY = resizeStartRef.current.y;

          // Free resize (no aspect ratio lock)
          switch (handle) {
            case 'top':
              newHeight = Math.max(minSize, resizeStartRef.current.height - deltaY);
              newY = resizeStartRef.current.y + deltaY;
              break;
            case 'bottom':
              newHeight = Math.max(minSize, resizeStartRef.current.height + deltaY);
              break;
            case 'left':
              newWidth = Math.max(minSize, resizeStartRef.current.width - deltaX);
              newX = resizeStartRef.current.x + deltaX;
              break;
            case 'right':
              newWidth = Math.max(minSize, resizeStartRef.current.width + deltaX);
              break;
            case 'top-left':
              newWidth = Math.max(minSize, resizeStartRef.current.width - deltaX);
              newHeight = Math.max(minSize, resizeStartRef.current.height - deltaY);
              newX = resizeStartRef.current.x + deltaX;
              newY = resizeStartRef.current.y + deltaY;
              break;
            case 'top-right':
              newWidth = Math.max(minSize, resizeStartRef.current.width + deltaX);
              newHeight = Math.max(minSize, resizeStartRef.current.height - deltaY);
              newY = resizeStartRef.current.y + deltaY;
              break;
            case 'bottom-left':
              newWidth = Math.max(minSize, resizeStartRef.current.width - deltaX);
              newHeight = Math.max(minSize, resizeStartRef.current.height + deltaY);
              newX = resizeStartRef.current.x + deltaX;
              break;
            case 'bottom-right':
              newWidth = Math.max(minSize, resizeStartRef.current.width + deltaX);
              newHeight = Math.max(minSize, resizeStartRef.current.height + deltaY);
              break;
          }

          // Boundary checks
          newWidth = Math.min(newWidth, canvasSize.width - newX);
          newHeight = Math.min(newHeight, canvasSize.height - newY);
          newX = Math.max(0, newX);
          newY = Math.max(0, newY);

          return {
            ...img,
            width: Math.round(newWidth),
            height: Math.round(newHeight),
            x: Math.round(newX),
            y: Math.round(newY),
          };
        }));
      } else {
        setTexts(prev => prev.map(text => {
          if (text.id !== id) return text;

          const minSize = 20;
          let newWidth = resizeStartRef.current.width;
          let newHeight = resizeStartRef.current.height;
          let newX = resizeStartRef.current.x;
          let newY = resizeStartRef.current.y;

          switch (handle) {
            case 'right':
              newWidth = Math.max(minSize, resizeStartRef.current.width + deltaX);
              break;
            case 'bottom':
              newHeight = Math.max(minSize, resizeStartRef.current.height + deltaY);
              break;
            case 'bottom-right':
              newWidth = Math.max(minSize, resizeStartRef.current.width + deltaX);
              newHeight = Math.max(minSize, resizeStartRef.current.height + deltaY);
              break;
          }

          newWidth = Math.min(newWidth, canvasSize.width - newX);
          newHeight = Math.min(newHeight, canvasSize.height - newY);

          return {
            ...text,
            width: Math.round(newWidth),
            height: Math.round(newHeight),
          };
        }));
      }
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const rotateSelected = (degrees: number) => {
    if (!selected) return;
    
    if (selected.type === 'image') {
      setImages(prev => prev.map(img =>
        img.id === selected.data.id
          ? { ...img, rotation: (img.rotation + degrees) % 360 }
          : img
      ));
    } else {
      setTexts(prev => prev.map(text =>
        text.id === selected.data.id
          ? { ...text, rotation: (text.rotation + degrees) % 360 }
          : text
      ));
    }
  };

  const updateText = (id: number, updates: Partial<TextData>) => {
    setTexts(prev => prev.map(text =>
      text.id === id ? { ...text, ...updates } : text
    ));
    
    if (selected && selected.type === 'text' && selected.data.id === id) {
      setSelected({ type: 'text', data: { ...selected.data, ...updates } });
    }
  };

  // Helper function to draw rotated image on canvas
  const drawRotatedImage = (ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number, rotation: number) => {
    ctx.save();
    ctx.translate(x + width / 2, y + height / 2);
    ctx.rotate(rotation * Math.PI / 180);
    ctx.drawImage(image, -width / 2, -height / 2, width, height);
    ctx.restore();
  };

  const generatePDF = async (forPreview = false) => {
    if (images.length === 0 && texts.length === 0) {
      alert("Please add some content first!");
      return;
    }

    setIsGeneratingPDF(true);
    
    try {
      console.log("Generating PDF...");
      
      // Get paper size
      const paper = PAPER_SIZES[paperSize];
      
      // Create a canvas to render everything with rotation
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = canvasSize.width;
      tempCanvas.height = canvasSize.height;
      const ctx = tempCanvas.getContext('2d');
      
      if (!ctx) {
        throw new Error("Could not create canvas context");
      }
      
      // Set white background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);
      
      // Draw images with rotation
      for (const img of images) {
        const image = new window.Image();
        image.crossOrigin = 'anonymous';
        image.src = img.url;
        
        await new Promise((resolve) => {
          image.onload = resolve;
        });
        
        drawRotatedImage(ctx, image, img.x, img.y, img.width, img.height, img.rotation);
      }
      
      // Draw texts with rotation
      for (const text of texts) {
        ctx.save();
        ctx.translate(text.x + text.width / 2, text.y + text.height / 2);
        ctx.rotate(text.rotation * Math.PI / 180);
        
        ctx.font = `${text.fontSize}px ${text.fontFamily}`;
        ctx.fillStyle = text.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        
        // Split text by lines and draw
        const lines = text.text.split('\n');
        const lineHeight = text.fontSize * 1.2;
        
        lines.forEach((line, index) => {
          ctx.fillText(line, -text.width / 2, -text.height / 2 + (index * lineHeight));
        });
        
        ctx.restore();
      }
      
      // Create PDF from canvas
      const pdf = new jsPDF({
        orientation: paper.width > paper.height ? 'l' : 'p',
        unit: 'mm',
        format: [paper.width, paper.height]
      });
      
      // Convert canvas to image and add to PDF
      const imgData = tempCanvas.toDataURL('image/jpeg', 0.9);
      const imgWidth = paper.width;
      const imgHeight = (canvasSize.height * paper.width) / canvasSize.width;
      
      pdf.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight);
      
      if (forPreview) {
        // Generate preview URL
        const pdfOutput = pdf.output('datauristring');
        setPdfPreviewUrl(pdfOutput);
        setShowPdfPreview(true);
      } else {
        // Download PDF
        pdf.save(`image-editor-${paper.name}-${new Date().getTime()}.pdf`);
      }
      
      setIsGeneratingPDF(false);
      console.log("PDF generated successfully");
      
    } catch (error) {
      console.error("Error generating PDF:", error);
      setIsGeneratingPDF(false);
      alert("Failed to generate PDF. Please try again.");
    }
  };

  const downloadPDF = () => {
    generatePDF(false);
  };

  const previewPDF = () => {
    generatePDF(true);
  };

  const openMenu = (type: 'image' | 'text', data: ImageData | TextData, e: React.MouseEvent | React.TouchEvent) => {
    if (resizeMode || cropMode || dragStartRef.current.dragging) return;
    e.stopPropagation();
    
    // Fix TypeScript issue with setSelected
    if (type === 'image') {
      setSelected({ type: 'image', data: data as ImageData });
    } else {
      setSelected({ type: 'text', data: data as TextData });
    }
    setTextMode(type === 'text');
  };

  const deleteSelected = () => {
    if (!selected) return;
    
    if (selected.type === 'image') {
      setImages(prev => prev.filter(img => img.id !== selected.data.id));
    } else {
      setTexts(prev => prev.filter(text => text.id !== selected.data.id));
    }
    setSelected(null);
  };

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      images.forEach(img => {
        URL.revokeObjectURL(img.url);
      });
    };
  }, []);

  // Render nothing on server
  if (!isClient) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900 text-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500 mx-auto mb-4"></div>
          <p>Loading Image Editor...</p>
        </div>
      </div>
    );
  }

  return (
    <div 
      ref={mainContainerRef}
      className={`min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900 text-white ${isFullscreen ? 'fixed inset-0 z-50 overflow-hidden' : ''}`}
    >
      {/* Header */}
      <div className={`sticky top-0 z-50 bg-gray-900/90 backdrop-blur-xl border-b border-gray-700/50 ${isFullscreen ? 'hidden' : ''}`}>
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div className="flex items-center justify-between w-full sm:w-auto">
              <div>
                <h1 className="text-xl sm:text-2xl md:text-3xl font-bold bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent">
                  ✨ PDF Generate
                </h1>
                <p className="text-gray-400 text-xs sm:text-sm mt-1 hidden sm:block">Create stunning layouts with images and text</p>
              </div>
              
              {/* Mobile Menu Button */}
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="sm:hidden p-2 bg-gray-800 rounded-lg"
              >
                <FiMenu className="text-xl" />
              </button>
            </div>
            
            {/* Mobile Menu Dropdown */}
            {mobileMenuOpen && (
              <div className="sm:hidden w-full mt-3 bg-gray-800/90 backdrop-blur-lg rounded-xl p-4 border border-gray-700">
                <div className="flex flex-col gap-2">
                  <button
                    onClick={triggerFileUpload}
                    className="flex items-center justify-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-500 to-blue-600 rounded-lg hover:from-blue-600 hover:to-blue-700 transition-all"
                  >
                    <FiUpload />
                    <span>Upload Images</span>
                  </button>
                  
                  <button
                    onClick={previewPDF}
                    disabled={isGeneratingPDF || (images.length === 0 && texts.length === 0)}
                    className={`flex items-center justify-center gap-2 px-4 py-2 rounded-lg transition-all ${isGeneratingPDF || (images.length === 0 && texts.length === 0) ? 'bg-gray-700 cursor-not-allowed' : 'bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700'}`}
                  >
                    <FiEye />
                    <span>Preview</span>
                  </button>
                  
                  <button
                    onClick={downloadPDF}
                    disabled={isGeneratingPDF || (images.length === 0 && texts.length === 0)}
                    className={`flex items-center justify-center gap-2 px-4 py-2 rounded-lg transition-all ${isGeneratingPDF || (images.length === 0 && texts.length === 0) ? 'bg-gray-700 cursor-not-allowed' : 'bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700'}`}
                  >
                    <FiDownload />
                    <span>Download PDF</span>
                  </button>
                </div>
              </div>
            )}
            
            {/* Desktop Buttons */}
            <div className="hidden sm:flex flex-wrap gap-2">
              <button
                onClick={triggerFileUpload}
                className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-gradient-to-r from-blue-500 to-blue-600 rounded-lg hover:from-blue-600 hover:to-blue-700 transition-all text-sm sm:text-base"
              >
                <FiUpload />
                <span className="hidden xs:inline">Upload Images</span>
              </button>
              
              <button
                onClick={previewPDF}
                disabled={isGeneratingPDF || (images.length === 0 && texts.length === 0)}
                className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg transition-all text-sm sm:text-base ${isGeneratingPDF || (images.length === 0 && texts.length === 0) ? 'bg-gray-700 cursor-not-allowed' : 'bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700'}`}
              >
                <FiEye />
                <span className="hidden xs:inline">Preview</span>
              </button>
              
              <button
                onClick={downloadPDF}
                disabled={isGeneratingPDF || (images.length === 0 && texts.length === 0)}
                className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg transition-all text-sm sm:text-base ${isGeneratingPDF || (images.length === 0 && texts.length === 0) ? 'bg-gray-700 cursor-not-allowed' : 'bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700'}`}
              >
                <FiDownload />
                <span className="hidden xs:inline">Download</span>
              </button>
              
              <button
                onClick={toggleFullscreen}
                className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-gradient-to-r from-gray-700 to-gray-800 rounded-lg hover:from-gray-600 hover:to-gray-700 transition-all text-sm sm:text-base"
              >
                {isFullscreen ? <FiMinimize /> : <FiMaximize />}
                <span className="hidden xs:inline">{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Controls */}
      {isFullscreen && (
        <div className="fixed top-0 left-0 right-0 z-50 bg-gray-900/90 backdrop-blur-xl border-b border-gray-700/50 p-3">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent">
                ✨ Image Editor (Fullscreen)
              </h1>
              <span className="text-xs text-gray-400">Zoom: {(canvasScale * 100).toFixed(0)}%</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowMobileControls(!showMobileControls)}
                className="p-2 bg-gray-800 rounded-lg"
              >
                <FiMenu />
              </button>
              <button
                onClick={toggleFullscreen}
                className="p-2 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30"
              >
                <FiMinimize />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className={`${isFullscreen ? 'fixed inset-0 pt-16 pb-20 overflow-hidden' : 'max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-6'}`}>
        <div className={`flex flex-col lg:flex-row gap-4 sm:gap-6 h-full ${isFullscreen ? 'p-2' : ''}`}>
          {/* Mobile Tools Bar */}
          {(!isFullscreen || showMobileControls) && (
            <div className={`${isFullscreen ? 'fixed bottom-20 left-0 right-0 z-40' : 'lg:hidden mb-4'}`}>
              <div className="bg-gray-800/90 backdrop-blur-sm rounded-2xl p-3 border border-gray-700/50 mx-3">
                <div className="flex flex-wrap gap-3 justify-between items-center">
                  <div className="flex-1 min-w-[140px]">
                    <label className="block text-xs font-medium mb-1 text-gray-300">Paper Size</label>
                    <select 
                      value={paperSize}
                      onChange={(e) => setPaperSize(e.target.value as keyof typeof PAPER_SIZES)}
                      className="w-full bg-gray-700/50 border border-gray-600 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    >
                      {Object.entries(PAPER_SIZES).map(([key, size]) => (
                        <option key={key} value={key}>
                          {size.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setShowGrid(!showGrid)}
                      className={`p-2 rounded-lg ${showGrid ? 'bg-blue-500/20 text-blue-400' : 'bg-gray-700/50 text-gray-400'}`}
                      title="Toggle Grid"
                    >
                      <FiGrid />
                    </button>
                    
                    <button
                      onClick={() => setSnapToGrid(!snapToGrid)}
                      className={`p-2 rounded-lg ${snapToGrid ? 'bg-green-500/20 text-green-400' : 'bg-gray-700/50 text-gray-400'}`}
                      title="Snap to Grid"
                    >
                      {snapToGrid ? <FiLock /> : <FiUnlock />}
                    </button>
                    
                    <button
                      onClick={addText}
                      className="p-2 bg-gradient-to-r from-purple-500 to-purple-600 rounded-lg hover:from-purple-600 hover:to-purple-700 transition-all"
                      title="Add Text"
                    >
                      <FiType />
                    </button>
                    
                    <button
                      onClick={() => setResizeMode(!resizeMode)}
                      className={`p-2 rounded-lg ${resizeMode ? 'bg-yellow-500/20 text-yellow-400' : 'bg-gray-700/50 text-gray-400'}`}
                      title="Resize Mode"
                    >
                      <TbResize />
                    </button>
                    
                    {isFullscreen && (
                      <button
                        onClick={toggleFullscreen}
                        className="p-2 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30"
                        title="Exit Fullscreen"
                      >
                        <FiMinimize />
                      </button>
                    )}
                  </div>
                </div>
                
                {/* Mobile Zoom Controls */}
                <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-700/50">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setIsPanning(!isPanning)}
                      className={`p-2 rounded-lg ${isPanning ? 'bg-blue-500/20 text-blue-400' : 'bg-gray-700/50 text-gray-400'}`}
                      title={isPanning ? "Panning Mode ON - Drag canvas to move" : "Panning Mode OFF"}
                    >
                      <TbHandMove />
                    </button>
                    <span className="text-xs text-gray-400">
                      {isPanning ? "Drag to pan" : "Tap to select"}
                    </span>
                  </div>
                  
                  <div className="flex items-center gap-1">
                    <button
                      onClick={zoomOut}
                      className="p-2 bg-gray-700/50 rounded-lg hover:bg-gray-700"
                      title="Zoom Out"
                    >
                      <FiZoomOut />
                    </button>
                    <span className="text-xs px-2">{(canvasScale * 100).toFixed(0)}%</span>
                    <button
                      onClick={zoomIn}
                      className="p-2 bg-gray-700/50 rounded-lg hover:bg-gray-700"
                      title="Zoom In"
                    >
                      <FiZoomIn />
                    </button>
                    <button
                      onClick={resetView}
                      className="p-2 bg-gray-700/50 rounded-lg hover:bg-gray-700 ml-1"
                      title="Reset View"
                    >
                      <FiMaximize2 />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Left Sidebar - Tools (Desktop) */}
          {!isFullscreen && (
            <div className="hidden lg:block w-full lg:w-64">
              <div className="bg-gray-800/50 backdrop-blur-sm rounded-2xl p-4 border border-gray-700/50">
                <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-blue-500"></div>
                  Tools
                </h3>
                
                <div className="space-y-4">
                  {/* Paper Size */}
                  <div>
                    <label className="block text-sm font-medium mb-2 text-gray-300">Paper Size</label>
                    <select 
                      value={paperSize}
                      onChange={(e) => setPaperSize(e.target.value as keyof typeof PAPER_SIZES)}
                      className="w-full bg-gray-700/50 border border-gray-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {Object.entries(PAPER_SIZES).map(([key, size]) => (
                        <option key={key} value={key}>
                          {size.name} ({size.width}x{size.height}mm)
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Grid Controls */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-medium text-gray-300">Grid</label>
                      <button
                        onClick={() => setShowGrid(!showGrid)}
                        className={`p-1.5 rounded-lg ${showGrid ? 'bg-blue-500/20 text-blue-400' : 'bg-gray-700/50 text-gray-400'}`}
                      >
                        <FiGrid />
                      </button>
                    </div>
                    
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-medium text-gray-300">Snap to Grid</label>
                      <button
                        onClick={() => setSnapToGrid(!snapToGrid)}
                        className={`p-1.5 rounded-lg ${snapToGrid ? 'bg-green-500/20 text-green-400' : 'bg-gray-700/50 text-gray-400'}`}
                      >
                        {snapToGrid ? <FiLock /> : <FiUnlock />}
                      </button>
                    </div>
                  </div>

                  {/* Add Text Button */}
                  <button
                    onClick={addText}
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-purple-500 to-purple-600 rounded-lg hover:from-purple-600 hover:to-purple-700 transition-all"
                  >
                    <FiType />
                    <span>Add Text Box</span>
                  </button>

                  {/* Mode Toggles */}
                  <div className="space-y-2">
                    <button
                      onClick={() => setResizeMode(!resizeMode)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg transition-all ${resizeMode ? 'bg-gradient-to-r from-yellow-500/20 to-yellow-600/20 border border-yellow-500/30' : 'bg-gray-700/30 hover:bg-gray-700/50'}`}
                    >
                      <div className="flex items-center gap-2">
                        <TbResize />
                        <span className="text-sm">Resize Mode</span>
                      </div>
                      <div className={`w-2 h-2 rounded-full ${resizeMode ? 'bg-yellow-500' : 'bg-gray-500'}`}></div>
                    </button>
                    
                    <button
                      onClick={toggleFullscreen}
                      className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-gray-700/30 hover:bg-gray-700/50 rounded-lg transition-all"
                    >
                      {isFullscreen ? <FiMinimize /> : <FiMaximize />}
                      <span className="text-sm">{isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}</span>
                    </button>
                  </div>

                  {/* Stats */}
                  <div className="pt-4 border-t border-gray-700/50">
                    <h4 className="text-sm font-medium mb-2 text-gray-300">Statistics</h4>
                    <div className="space-y-1 text-sm">
                      <div className="flex justify-between">
                        <span className="text-gray-400">Images:</span>
                        <span className="font-medium">{images.length}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-400">Text Boxes:</span>
                        <span className="font-medium">{texts.length}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-400">Canvas:</span>
                        <span className="font-medium">{canvasSize.width}×{canvasSize.height}px</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Canvas Area */}
          <div className="flex-1">
            <div className={`bg-gray-800/50 backdrop-blur-sm rounded-2xl p-3 sm:p-4 border border-gray-700/50 ${isFullscreen ? 'h-full' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2">
                  {!isFullscreen && (
                    <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-gray-700/50 rounded-lg">
                      <TbGridDots className="text-blue-400" />
                      <span className="text-sm">{PAPER_SIZES[paperSize].name}</span>
                    </div>
                  )}
                  <div className="text-xs sm:text-sm text-gray-400">
                    {canvasSize.width} × {canvasSize.height}px | Zoom: {(canvasScale * 100).toFixed(0)}%
                  </div>
                </div>
                
                {/* Desktop Zoom Controls */}
                <div className="hidden sm:flex items-center gap-2">
                  <button
                    onClick={() => setIsPanning(!isPanning)}
                    className={`p-2 rounded-lg ${isPanning ? 'bg-blue-500/20 text-blue-400' : 'bg-gray-700/50 text-gray-400'}`}
                    title={isPanning ? "Panning Mode ON - Drag canvas to move" : "Panning Mode OFF"}
                  >
                    <TbHandMove />
                  </button>
                  <button
                    onClick={zoomOut}
                    className="p-2 bg-gray-700/50 rounded-lg hover:bg-gray-700"
                    title="Zoom Out"
                  >
                    <FiZoomOut />
                  </button>
                  <button
                    onClick={zoomIn}
                    className="p-2 bg-gray-700/50 rounded-lg hover:bg-gray-700"
                    title="Zoom In"
                  >
                    <FiZoomIn />
                  </button>
                  <button
                    onClick={resetView}
                    className="p-2 bg-gray-700/50 rounded-lg hover:bg-gray-700"
                    title="Reset View"
                  >
                    <FiMaximize2 />
                  </button>
                  <button
                    onClick={toggleFullscreen}
                    className={`p-2 rounded-lg ${isFullscreen ? 'bg-red-500/20 text-red-400' : 'bg-gray-700/50 text-gray-400'}`}
                    title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
                  >
                    {isFullscreen ? <FiMinimize /> : <FiMaximize />}
                  </button>
                </div>
                
                {/* Selected Object Controls */}
                {selected && (
                  <div className="flex flex-wrap gap-1 sm:gap-2">
                    {/* Rotation Controls */}
                    <div className="flex items-center gap-1 bg-gray-700/50 rounded-lg p-1">
                      <button
                        onClick={() => rotateSelected(-15)}
                        className="p-1 sm:p-1.5 hover:bg-gray-600 rounded"
                        title="Rotate -15°"
                      >
                        <FiRotateCcw className="text-sm sm:text-base" />
                      </button>
                      <button
                        onClick={() => rotateSelected(15)}
                        className="p-1 sm:p-1.5 hover:bg-gray-600 rounded"
                        title="Rotate +15°"
                      >
                        <FiRotateCw className="text-sm sm:text-base" />
                      </button>
                    </div>
                    
                    {/* Delete Button */}
                    <button
                      onClick={deleteSelected}
                      className="px-2 sm:px-3 py-1 sm:py-1.5 bg-gradient-to-r from-red-500/20 to-red-600/20 text-red-400 rounded-lg hover:from-red-500/30 hover:to-red-600/30 transition-all text-xs sm:text-sm"
                    >
                      Delete
                    </button>
                    
                    {/* Crop Button (for images only) */}
                    {selected.type === 'image' && (
                      <button
                        onClick={() => setCropMode(true)}
                        className="px-2 sm:px-3 py-1 sm:py-1.5 bg-gradient-to-r from-green-500/20 to-green-600/20 text-green-400 rounded-lg hover:from-green-500/30 hover:to-green-600/30 transition-all text-xs sm:text-sm"
                      >
                        Crop
                      </button>
                    )}
                  </div>
                )}
              </div>
              
              {/* Mobile Navigation Controls (Fullscreen) */}
              {isFullscreen && (
                <div className="fixed right-3 top-24 z-30 flex flex-col gap-2">
                  <button
                    onClick={() => panCanvas('up')}
                    className="p-3 bg-gray-800/80 backdrop-blur-sm rounded-full hover:bg-gray-700/80"
                  >
                    <FiChevronUp />
                  </button>
                  <div className="flex gap-2">
                    <button
                      onClick={() => panCanvas('left')}
                      className="p-3 bg-gray-800/80 backdrop-blur-sm rounded-full hover:bg-gray-700/80"
                    >
                      <FiChevronLeft />
                    </button>
                    <button
                      onClick={resetView}
                      className="p-3 bg-blue-500/80 backdrop-blur-sm rounded-full hover:bg-blue-600/80"
                    >
                      <FiMaximize2 />
                    </button>
                    <button
                      onClick={() => panCanvas('right')}
                      className="p-3 bg-gray-800/80 backdrop-blur-sm rounded-full hover:bg-gray-700/80"
                    >
                      <FiChevronRight />
                    </button>
                  </div>
                  <button
                    onClick={() => panCanvas('down')}
                    className="p-3 bg-gray-800/80 backdrop-blur-sm rounded-full hover:bg-gray-700/80"
                  >
                    <FiChevronDown />
                  </button>
                </div>
              )}
              
              {/* Canvas Container with Pan and Zoom */}
              <div 
                ref={canvasContainerRef}
                className="relative overflow-hidden rounded-xl bg-gray-900/50"
                style={{ 
                  height: isFullscreen ? 'calc(100vh - 180px)' : '60vh',
                  cursor: isPanning ? 'grab' : 'default'
                }}
                onMouseDown={startPan}
                onTouchStart={startPan}
              >
                {/* Canvas Wrapper with Transform */}
                <div 
                  ref={canvasWrapperRef}
                  className="absolute inset-0"
                  style={{
                    transform: `translate(${canvasOffset.x * canvasScale}px, ${canvasOffset.y * canvasScale}px) scale(${canvasScale})`,
                    transformOrigin: '0 0',
                    transition: isPanning ? 'none' : 'transform 0.2s ease-out'
                  }}
                >
                  <div 
                    ref={pdfRef}
                    className="relative bg-white rounded-lg overflow-hidden shadow-2xl"
                    style={{ 
                      width: `${canvasSize.width}px`, 
                      height: `${canvasSize.height}px`,
                      backgroundImage: `linear-gradient(45deg, #f0f0f0 25%, transparent 25%),
                                        linear-gradient(-45deg, #f0f0f0 25%, transparent 25%),
                                        linear-gradient(45deg, transparent 75%, #f0f0f0 75%),
                                        linear-gradient(-45deg, transparent 75%, #f0f0f0 75%)`,
                      backgroundSize: '20px 20px',
                      backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px'
                    }}
                    onClick={(e) => {
                      if (!resizeMode && !cropMode && e.target === e.currentTarget) {
                        setSelected(null);
                        setTextMode(false);
                      }
                    }}
                  >
                    {/* Grid Overlay */}
                    {showGrid && (
                      <div className="absolute inset-0 pointer-events-none"
                        style={{
                          backgroundImage: `
                            linear-gradient(to right, rgba(100, 100, 255, 0.1) 1px, transparent 1px),
                            linear-gradient(to bottom, rgba(100, 100, 255, 0.1) 1px, transparent 1px)
                          `,
                          backgroundSize: `${GRID_SIZE}px ${GRID_SIZE}px`
                        }}
                      />
                    )}
                    
                    {/* Images */}
                    {images.map((img) => (
                      <div
                        key={img.id}
                        className={`absolute cursor-move transition-all duration-150 ${selected?.type === 'image' && selected.data.id === img.id ? 'ring-2 ring-blue-500 shadow-xl' : 'hover:ring-1 hover:ring-gray-300'}`}
                        style={{ 
                          top: `${img.y}px`, 
                          left: `${img.x}px`,
                          width: `${img.width}px`,
                          height: `${img.height}px`,
                          transform: `rotate(${img.rotation}deg)`,
                          transformOrigin: 'center'
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          openMenu('image', img, e);
                          setTextMode(false);
                        }}
                        onMouseDown={(e) => handleMouseDown('image', img.id, e)}
                        onTouchStart={(e) => handleTouchStart('image', img.id, e)}
                      >
                        <div className="relative w-full h-full">
                          <img
                            src={img.url}
                            alt={`Image ${img.id}`}
                            className="w-full h-full object-contain select-none"
                            draggable={false}
                            onDragStart={(e) => e.preventDefault()}
                          />
                          
                          {/* Resize handles */}
                          {resizeMode && selected?.type === 'image' && selected.data.id === img.id && (
                            <>
                              {/* Corner handles */}
                              {['top-left', 'top-right', 'bottom-left', 'bottom-right'].map((position) => (
                                <div
                                  key={position}
                                  className={`absolute w-3 h-3 sm:w-4 sm:h-4 bg-yellow-500 rounded-full border-2 border-white cursor-nwse-resize ${
                                    position === 'top-left' ? 'top-0 left-0 -translate-x-1/2 -translate-y-1/2' :
                                    position === 'top-right' ? 'top-0 right-0 translate-x-1/2 -translate-y-1/2' :
                                    position === 'bottom-left' ? 'bottom-0 left-0 -translate-x-1/2 translate-y-1/2' :
                                    'bottom-0 right-0 translate-x-1/2 translate-y-1/2'
                                  }`}
                                  onMouseDown={(e) => startResize('image', img.id, position, e)}
                                />
                              ))}
                              
                              {/* Side handles */}
                              {['top', 'bottom', 'left', 'right'].map((position) => (
                                <div
                                  key={position}
                                  className={`absolute bg-yellow-500 border-2 border-white ${
                                    position === 'top' ? 'top-0 left-1/2 w-6 h-2 sm:w-8 sm:h-3 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize rounded-t' :
                                    position === 'bottom' ? 'bottom-0 left-1/2 w-6 h-2 sm:w-8 sm:h-3 -translate-x-1/2 translate-y-1/2 cursor-ns-resize rounded-b' :
                                    position === 'left' ? 'top-1/2 left-0 w-2 h-6 sm:w-3 sm:h-8 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-l' :
                                    'top-1/2 right-0 w-2 h-6 sm:w-3 sm:h-8 translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-r'
                                  }`}
                                  onMouseDown={(e) => startResize('image', img.id, position, e)}
                                />
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                    
                    {/* Text Boxes */}
                    {texts.map((text) => (
                      <div
                        key={text.id}
                        className={`absolute cursor-move transition-all duration-150 ${selected?.type === 'text' && selected.data.id === text.id ? 'ring-2 ring-purple-500 shadow-lg' : 'hover:ring-1 hover:ring-purple-300'}`}
                        style={{ 
                          top: `${text.y}px`, 
                          left: `${text.x}px`,
                          width: `${text.width}px`,
                          height: `${text.height}px`,
                          transform: `rotate(${text.rotation}deg)`,
                          transformOrigin: 'center'
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          openMenu('text', text, e);
                          setTextMode(true);
                        }}
                        onMouseDown={(e) => handleMouseDown('text', text.id, e)}
                        onTouchStart={(e) => handleTouchStart('text', text.id, e)}
                      >
                        <div className="relative w-full h-full p-1 sm:p-2">
                          {textMode && selected?.type === 'text' && selected.data.id === text.id ? (
                            <textarea
                              ref={textInputRef}
                              value={text.text}
                              onChange={(e) => updateText(text.id, { text: e.target.value })}
                              className="w-full h-full bg-transparent border-none outline-none resize-none text-white"
                              style={{
                                fontSize: `${text.fontSize}px`,
                                color: text.color,
                                fontFamily: text.fontFamily,
                                lineHeight: '1.4'
                              }}
                              onBlur={() => setTextMode(false)}
                              autoFocus
                            />
                          ) : (
                            <div
                              className="w-full h-full flex items-center"
                              style={{
                                fontSize: `${text.fontSize}px`,
                                color: text.color,
                                fontFamily: text.fontFamily,
                                lineHeight: '1.4'
                              }}
                              onDoubleClick={() => {
                                setSelected({ type: 'text', data: text });
                                setTextMode(true);
                                setTimeout(() => {
                                  textInputRef.current?.focus();
                                  textInputRef.current?.select();
                                }, 100);
                              }}
                            >
                              {text.text}
                            </div>
                          )}
                          
                          {/* Text resize handle */}
                          {resizeMode && selected?.type === 'text' && selected.data.id === text.id && (
                            <div
                              className="absolute bottom-0 right-0 w-3 h-3 sm:w-4 sm:h-4 bg-purple-500 rounded-full border-2 border-white cursor-nwse-resize translate-x-1/2 translate-y-1/2"
                              onMouseDown={(e) => startResize('text', text.id, 'bottom-right', e)}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                    
                    {/* Empty State */}
                    {images.length === 0 && texts.length === 0 && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-400 p-4 sm:p-8">
                        <div className="p-4 sm:p-8 rounded-2xl bg-gray-800/50 border border-gray-700 max-w-md text-center">
                          <FiImage className="text-4xl sm:text-6xl mb-3 sm:mb-4 mx-auto opacity-30" />
                          <h3 className="text-lg sm:text-xl font-semibold mb-2">Empty Canvas</h3>
                          <p className="mb-4 sm:mb-6 text-sm sm:text-base">Upload images or add text to get started</p>
                          <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 justify-center">
                            <button
                              onClick={triggerFileUpload}
                              className="px-4 py-2 sm:px-6 sm:py-3 bg-gradient-to-r from-blue-500 to-blue-600 rounded-lg hover:from-blue-600 hover:to-blue-700 transition-all text-sm sm:text-base"
                            >
                              Upload Images
                            </button>
                            <button
                              onClick={addText}
                              className="px-4 py-2 sm:px-6 sm:py-3 bg-gradient-to-r from-purple-500 to-purple-600 rounded-lg hover:from-purple-600 hover:to-purple-700 transition-all text-sm sm:text-base"
                            >
                              Add Text
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                
                {/* Viewport Indicator */}
                <div className="absolute bottom-2 left-2 bg-black/70 text-white text-xs p-2 rounded-lg backdrop-blur-sm">
                  <div className="flex items-center gap-1">
                    <span>X: {Math.round(-canvasOffset.x)}</span>
                    <span>Y: {Math.round(-canvasOffset.y)}</span>
                    <span>Zoom: {(canvasScale * 100).toFixed(0)}%</span>
                  </div>
                </div>
                
                {/* Zoom Controls (Bottom Right) */}
                <div className="absolute bottom-2 right-2 flex flex-col gap-1">
                  <button
                    onClick={zoomIn}
                    className="p-2 bg-gray-800/80 backdrop-blur-sm rounded-lg hover:bg-gray-700/80"
                  >
                    <FiZoomIn />
                  </button>
                  <button
                    onClick={zoomOut}
                    className="p-2 bg-gray-800/80 backdrop-blur-sm rounded-lg hover:bg-gray-700/80"
                  >
                    <FiZoomOut />
                  </button>
                </div>
              </div>
              
              {/* File Input (Hidden) */}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*"
                onChange={handleUpload}
                className="hidden"
              />
              
              {/* Instructions */}
              {!isFullscreen && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-gray-400">
                  <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                    <span>• {isPanning ? "Drag canvas to navigate" : "Drag objects to move"}</span>
                    <span>• Click to select</span>
                    <span>• Enable resize for handles</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${showGrid ? 'bg-blue-500' : 'bg-gray-600'}`}></div>
                    <span>Grid: {showGrid ? 'ON' : 'OFF'}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar - Properties (Only in non-fullscreen) */}
          {!isFullscreen && (
            <div className="w-full lg:w-80">
              <div className="bg-gray-800/50 backdrop-blur-sm rounded-2xl p-3 sm:p-4 border border-gray-700/50">
                <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-green-500"></div>
                  Properties
                </h3>
                
                <div className="space-y-4 sm:space-y-6">
                  {/* Selected Object Properties */}
                  {selected ? (
                    selected.type === 'image' ? (
                      <div className="space-y-3 sm:space-y-4">
                        <h4 className="font-medium text-gray-300 text-sm sm:text-base">Image Properties</h4>
                        
                        <div className="space-y-2 sm:space-y-3">
                          <div>
                            <label className="block text-xs sm:text-sm text-gray-400 mb-1">Position</label>
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="number"
                                value={selected.data.x}
                                onChange={(e) => setImages(prev => prev.map(img =>
                                  img.id === selected.data.id ? { ...img, x: parseInt(e.target.value) } : img
                                ))}
                                className="w-full bg-gray-700/50 border border-gray-600 rounded px-2 py-1.5 text-xs sm:text-sm"
                                placeholder="X"
                              />
                              <input
                                type="number"
                                value={selected.data.y}
                                onChange={(e) => setImages(prev => prev.map(img =>
                                  img.id === selected.data.id ? { ...img, y: parseInt(e.target.value) } : img
                                ))}
                                className="w-full bg-gray-700/50 border border-gray-600 rounded px-2 py-1.5 text-xs sm:text-sm"
                                placeholder="Y"
                              />
                            </div>
                          </div>
                          
                          <div>
                            <label className="block text-xs sm:text-sm text-gray-400 mb-1">Size</label>
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="number"
                                value={selected.data.width}
                                onChange={(e) => setImages(prev => prev.map(img =>
                                  img.id === selected.data.id ? { ...img, width: parseInt(e.target.value) } : img
                                ))}
                                className="w-full bg-gray-700/50 border border-gray-600 rounded px-2 py-1.5 text-xs sm:text-sm"
                                placeholder="Width"
                              />
                              <input
                                type="number"
                                value={selected.data.height}
                                onChange={(e) => setImages(prev => prev.map(img =>
                                  img.id === selected.data.id ? { ...img, height: parseInt(e.target.value) } : img
                                ))}
                                className="w-full bg-gray-700/50 border border-gray-600 rounded px-2 py-1.5 text-xs sm:text-sm"
                                placeholder="Height"
                              />
                            </div>
                          </div>
                          
                          <div>
                            <label className="block text-xs sm:text-sm text-gray-400 mb-1">Rotation: {selected.data.rotation}°</label>
                            <input
                              type="range"
                              min="0"
                              max="360"
                              value={selected.data.rotation}
                              onChange={(e) => setImages(prev => prev.map(img =>
                                img.id === selected.data.id ? { ...img, rotation: parseInt(e.target.value) } : img
                              ))}
                              className="w-full"
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3 sm:space-y-4">
                        <h4 className="font-medium text-gray-300 text-sm sm:text-base">Text Properties</h4>
                        
                        <div className="space-y-2 sm:space-y-3">
                          <div>
                            <label className="block text-xs sm:text-sm text-gray-400 mb-1">Text Content</label>
                            <textarea
                              value={selected.data.text}
                              onChange={(e) => updateText(selected.data.id, { text: e.target.value })}
                              className="w-full bg-gray-700/50 border border-gray-600 rounded px-2 py-1.5 text-xs sm:text-sm h-16 sm:h-20 resize-none"
                              placeholder="Enter text here"
                            />
                          </div>
                          
                          <div>
                            <label className="block text-xs sm:text-sm text-gray-400 mb-1">Font Size</label>
                            <input
                              type="range"
                              min="8"
                              max="72"
                              value={selected.data.fontSize}
                              onChange={(e) => updateText(selected.data.id, { fontSize: parseInt(e.target.value) })}
                              className="w-full"
                            />
                            <div className="text-center text-xs sm:text-sm mt-1">{selected.data.fontSize}px</div>
                          </div>
                          
                          <div>
                            <label className="block text-xs sm:text-sm text-gray-400 mb-1">Text Color</label>
                            <div className="flex flex-wrap gap-1 sm:gap-2">
                              {['#ffffff', '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4', '#feca57', '#ff9ff3'].map((color) => (
                                <button
                                  key={color}
                                  onClick={() => updateText(selected.data.id, { color })}
                                  className={`w-6 h-6 sm:w-8 sm:h-8 rounded-full ${selected.data.color === color ? 'ring-2 ring-white' : ''}`}
                                  style={{ backgroundColor: color }}
                                  title={color}
                                />
                              ))}
                            </div>
                          </div>
                          
                          <div>
                            <label className="block text-xs sm:text-sm text-gray-400 mb-1">Font Family</label>
                            <select
                              value={selected.data.fontFamily}
                              onChange={(e) => updateText(selected.data.id, { fontFamily: e.target.value })}
                              className="w-full bg-gray-700/50 border border-gray-600 rounded px-2 py-1.5 text-xs sm:text-sm"
                            >
                              <option value="Arial, sans-serif">Arial</option>
                              <option value="Helvetica, sans-serif">Helvetica</option>
                              <option value="Georgia, serif">Georgia</option>
                              <option value="'Times New Roman', serif">Times New Roman</option>
                              <option value="'Courier New', monospace">Courier New</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="text-center py-6 sm:py-8 text-gray-400">
                      <FiEdit2 className="text-3xl sm:text-4xl mx-auto mb-2 sm:mb-3 opacity-30" />
                      <p className="text-sm sm:text-base">Select an object to edit its properties</p>
                    </div>
                  )}
                  
                  {/* Quick Actions */}
                  <div className="pt-3 sm:pt-4 border-t border-gray-700/50">
                    <h4 className="font-medium mb-2 sm:mb-3 text-gray-300 text-sm sm:text-base">Quick Actions</h4>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => {
                          setImages([]);
                          setTexts([]);
                          setSelected(null);
                        }}
                        disabled={images.length === 0 && texts.length === 0}
                        className={`p-2 sm:p-3 rounded-lg transition-all flex flex-col items-center gap-1 ${images.length === 0 && texts.length === 0 ? 'opacity-50 cursor-not-allowed' : 'bg-red-500/20 hover:bg-red-500/30 border border-red-500/30'}`}
                      >
                        <FiTrash2 className="text-sm sm:text-base" />
                        <span className="text-xs">Clear All</span>
                      </button>
                      
                      <button
                        onClick={() => window.location.reload()}
                        className="p-2 sm:p-3 rounded-lg transition-all flex flex-col items-center gap-1 bg-gray-700/30 hover:bg-gray-700/50"
                      >
                        <FiX className="text-sm sm:text-base" />
                        <span className="text-xs">Reset Editor</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Bottom Bar */}
      {isFullscreen && (
        <div className="fixed bottom-0 left-0 right-0 z-50 bg-gray-900/90 backdrop-blur-xl border-t border-gray-700/50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                onClick={triggerFileUpload}
                className="flex items-center gap-2 px-3 py-2 bg-gradient-to-r from-blue-500 to-blue-600 rounded-lg hover:from-blue-600 hover:to-blue-700 transition-all"
              >
                <FiUpload />
                <span>Upload</span>
              </button>
              
              <button
                onClick={addText}
                className="flex items-center gap-2 px-3 py-2 bg-gradient-to-r from-purple-500 to-purple-600 rounded-lg hover:from-purple-600 hover:to-purple-700 transition-all"
              >
                <FiType />
                <span>Add Text</span>
              </button>
              
              <button
                onClick={previewPDF}
                disabled={isGeneratingPDF || (images.length === 0 && texts.length === 0)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all ${isGeneratingPDF || (images.length === 0 && texts.length === 0) ? 'bg-gray-700 cursor-not-allowed' : 'bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700'}`}
              >
                <FiEye />
                <span>Preview</span>
              </button>
            </div>
            
            <div className="flex items-center gap-3">
              <div className="text-sm text-gray-400">
                {PAPER_SIZES[paperSize].name} | {(canvasScale * 100).toFixed(0)}%
              </div>
              
              <button
                onClick={downloadPDF}
                disabled={isGeneratingPDF || (images.length === 0 && texts.length === 0)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all ${isGeneratingPDF || (images.length === 0 && texts.length === 0) ? 'bg-gray-700 cursor-not-allowed' : 'bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700'}`}
              >
                <FiDownload />
                <span>Download PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PDF Preview Modal */}
      {showPdfPreview && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-gradient-to-br from-gray-800 to-gray-900 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden border border-gray-700">
            <div className="p-4 sm:p-6 border-b border-gray-700 flex justify-between items-center">
              <div>
                <h3 className="text-lg sm:text-xl font-semibold">PDF Preview</h3>
                <p className="text-gray-400 text-xs sm:text-sm">Preview of your {PAPER_SIZES[paperSize].name} document</p>
              </div>
              <button
                onClick={() => setShowPdfPreview(false)}
                className="p-2 hover:bg-gray-700 rounded-lg transition-colors"
              >
                <FiX className="text-lg sm:text-xl" />
              </button>
            </div>
            
            <div className="p-4 sm:p-6 overflow-auto">
              {pdfPreviewUrl ? (
                <div className="flex flex-col items-center">
                  <iframe
                    src={pdfPreviewUrl}
                    className="w-full h-[300px] sm:h-[500px] rounded-lg shadow-2xl border border-gray-600"
                    title="PDF Preview"
                  />
                  <div className="mt-4 sm:mt-6 flex flex-wrap gap-2 sm:gap-4 justify-center">
                    <button
                      onClick={() => {
                        setShowPdfPreview(false);
                        downloadPDF();
                      }}
                      className="flex items-center gap-2 px-4 py-2 sm:px-6 sm:py-3 bg-gradient-to-r from-green-500 to-green-600 rounded-lg hover:from-green-600 hover:to-green-700 transition-all text-sm sm:text-base"
                    >
                      <FiDownload />
                      Download PDF
                    </button>
                    <button
                      onClick={() => setShowPdfPreview(false)}
                      className="px-4 py-2 sm:px-6 sm:py-3 bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors text-sm sm:text-base"
                    >
                      Close Preview
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 sm:py-12">
                  <div className="animate-spin rounded-full h-10 w-10 sm:h-12 sm:w-12 border-t-2 border-b-2 border-blue-500 mb-3 sm:mb-4"></div>
                  <p className="text-sm sm:text-base">Generating preview...</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Crop Mode Modal */}
      {selected && selected.type === 'image' && cropMode && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-gradient-to-br from-gray-800 to-gray-900 rounded-2xl max-w-3xl w-full border border-gray-700">
            <div className="p-4 sm:p-6 border-b border-gray-700">
              <h3 className="text-lg sm:text-xl font-semibold">Crop Image</h3>
              <p className="text-gray-400 text-xs sm:text-sm">Adjust the crop area and click Apply</p>
            </div>
            
            <div className="p-4 sm:p-6">
              <div className="relative w-full h-[300px] sm:h-[400px]">
                <Cropper
                  image={selected.data.url}
                  crop={crop}
                  zoom={zoom}
                  aspect={selected.data.width / selected.data.height}
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={onCropComplete}
                />
              </div>
              
              <div className="flex flex-col sm:flex-row justify-between items-center mt-4 sm:mt-6 gap-3 sm:gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-sm">Zoom:</span>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.1}
                    value={zoom}
                    onChange={(e) => setZoom(parseFloat(e.target.value))}
                    className="w-24 sm:w-32"
                  />
                  <span className="text-sm min-w-[40px]">{zoom.toFixed(1)}x</span>
                </div>
                
                <div className="flex gap-2 sm:gap-3">
                  <button
                    onClick={() => {
                      setCropMode(false);
                      setSelected(null);
                    }}
                    className="px-3 py-2 sm:px-5 sm:py-2.5 bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors text-sm sm:text-base"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={applyCrop}
                    className="px-3 py-2 sm:px-5 sm:py-2.5 bg-gradient-to-r from-green-500 to-green-600 rounded-lg hover:from-green-600 hover:to-green-700 transition-all text-sm sm:text-base"
                  >
                    Apply Crop
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Footer (Non-fullscreen) */}
      {!isFullscreen && (
        <div className="mt-6 sm:mt-8 pb-4 sm:pb-6">
          <div className="max-w-7xl mx-auto px-3 sm:px-4">
            <div className="border-t border-gray-800 pt-4 sm:pt-6 text-center text-gray-500 text-xs sm:text-sm">
              <p>© {new Date().getFullYear()} All rights reserved.</p>
              <p className="mt-1">~ Alex .D Mekhail ~</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}