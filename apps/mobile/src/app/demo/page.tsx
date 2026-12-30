import { notFound } from 'next/navigation';
import { DemoGate } from '@/demo/DemoGate';

export default function DemoPage() {
  if (process.env.NEXT_PUBLIC_QALART_DEMO !== '1') {
    notFound();
  }
  return <DemoGate />;
}
