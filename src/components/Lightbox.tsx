import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

const LightboxModal = lazy(() => import('./LightboxModal'));

interface GalleryContextValue {
  images: string[];
  isOpen: boolean;
  currentIndex: number;
  open: (index: number) => void;
  close: () => void;
  next: () => void;
  prev: () => void;
}

const ImageGalleryContext = createContext<GalleryContextValue | null>(null);

export function useGallery(): GalleryContextValue {
  const ctx = useContext(ImageGalleryContext);
  if (!ctx) {
    return {
      images: [],
      isOpen: false,
      currentIndex: -1,
      open: () => {},
      close: () => {},
      next: () => {},
      prev: () => {},
    };
  }
  return ctx;
}

interface ImageGalleryProviderProps {
  images: string[];
  children: ReactNode;
}

export function ImageGalleryProvider({ images, children }: ImageGalleryProviderProps) {
  const [currentIndex, setCurrentIndex] = useState(-1);

  const isOpen = currentIndex >= 0;

  const open = useCallback((index: number) => {
    if (index >= 0) setCurrentIndex(index);
  }, []);

  const close = useCallback(() => setCurrentIndex(-1), []);

  const next = useCallback(() => {
    setCurrentIndex((i) => (i < 0 || images.length === 0 ? i : (i + 1) % images.length));
  }, [images.length]);

  const prev = useCallback(() => {
    setCurrentIndex((i) =>
      i < 0 || images.length === 0 ? i : (i - 1 + images.length) % images.length,
    );
  }, [images.length]);

  const value = useMemo<GalleryContextValue>(
    () => ({ images, isOpen, currentIndex, open, close, next, prev }),
    [images, isOpen, currentIndex, open, close, next, prev],
  );

  return (
    <ImageGalleryContext.Provider value={value}>
      {children}
      {isOpen && (
        <Suspense
          fallback={
            <div
              role="dialog"
              aria-modal="true"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/85"
              onClick={close}
            />
          }
        >
          <LightboxModal
            images={images}
            currentIndex={currentIndex}
            isOpen={isOpen}
            close={close}
            next={next}
            prev={prev}
          />
        </Suspense>
      )}
    </ImageGalleryContext.Provider>
  );
}
