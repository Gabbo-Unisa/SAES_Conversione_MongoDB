import { notFound } from 'next/navigation';
import { TicketPrint } from '../../../../../booking/ticket-print';

// Il titolo diventa il nome proposto per il PDF.
export const metadata = {
  title: 'Biglietto — SAES-OPS',
  robots: { index: false, follow: false },
};

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export default async function TicketPrintPage({
  params,
}: {
  params: Promise<{ id: string; ticketId: string }>;
}) {
  const { id, ticketId } = await params;
  if (!uuid.test(id) || !uuid.test(ticketId)) notFound();
  return <TicketPrint orderId={id} ticketId={ticketId} />;
}
