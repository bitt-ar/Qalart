import LabClient from './LabClient';

export default function LabPage() {
  if (process.env.NODE_ENV === 'production') {
    return null;
  }
  return <LabClient />;
}
