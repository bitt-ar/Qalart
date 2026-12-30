'use client';

import { useEffect, useState, type ComponentType } from 'react';

export default function LabGate() {
  const [Comp, setComp] = useState<ComponentType | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      void import('./LabClient').then((m) => setComp(() => m.default));
    }
  }, []);

  if (!Comp) return null;
  return <Comp />;
}
