import LabGate from './LabGate';

export default function LabPage() {
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.NEXT_PUBLIC_ENABLE_V3_LAB !== '1'
  ) {
    return null;
  }
  return <LabGate />;
}
