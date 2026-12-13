import { notFound } from 'next/navigation';
import { ReservationDetails } from '../../booking/reservation-details';
export default async function ReservationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) notFound();
  return <ReservationDetails id={id} />;
}
