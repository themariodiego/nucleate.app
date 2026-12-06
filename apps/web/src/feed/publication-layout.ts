import { createContext, useRef, useState } from 'react';

/** The publication and its notification can each cover the card first on departure. */
export function usePublicationLayout() {
  const card = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  return {
    card,
    height,
    measure: () => {
      if (card.current?.isConnected) setHeight(card.current.getBoundingClientRect().height);
    },
  };
}

export const PublicationLayout = createContext<ReturnType<typeof usePublicationLayout> | undefined>(
  undefined,
);
