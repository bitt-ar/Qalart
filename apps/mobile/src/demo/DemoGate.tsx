'use client';

import { notFound } from 'next/navigation';
import { useEffect, useState, type ComponentType } from 'react';

export function DemoGate() {
  const [Comp, setComp] = useState<ComponentType | null>(null);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_QALART_DEMO === '1') {
      void import('./DemoClient').then((mod) => {
        setComp(() => mod.DemoClient);
      });
    }
  }, []);

  if (process.env.NEXT_PUBLIC_QALART_DEMO !== '1') {
    notFound();
    return null;
  }

  return Comp ? <Comp /> : null;
}
