import { TicketList } from '../booking/ticket-list';
export default function TicketsPage() {
  return (
    <>
      <div className="account-page-heading">
        <h1>I miei biglietti</h1>
      </div>
      <TicketList />
    </>
  );
}
