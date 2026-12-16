import { useState, type ReactNode } from 'react';
import { Button } from '@eventflow/ui';
import { AdminCategories } from './admin-categories';
import { AdminCommission } from './admin-commission';
import { AdminEvents } from './admin-events';
import { AdminOrganizers } from './admin-organizers';
import { AdminPlatformReport, AdminSales } from './admin-reports';

const sections = [
  { key: 'organizers', label: 'Organizzatori' },
  { key: 'events', label: 'Eventi' },
  { key: 'categories', label: 'Categorie di evento' },
  { key: 'commission', label: 'Commissione' },
  { key: 'platform', label: 'Cruscotto' },
  { key: 'sales', label: 'Vendite' },
] as const;
type Section = (typeof sections)[number]['key'];

/** Web Amministratore: organizzatori, eventi, categorie di evento, commissione e cruscotti. */
export default function AdminPage() {
  const [active, setActive] = useState<Section>('organizers');
  // L'organizzatore scelto dall'elenco degli eventi: si apre la sua pagina (UC-ADM-04, 5a).
  const [organizer, setOrganizer] = useState<string | null>(null);
  const content: Record<Section, ReactNode> = {
    organizers: <AdminOrganizers key={organizer ?? 'tutti'} initialSelected={organizer} />,
    events: (
      <AdminEvents
        onOpenOrganizer={(id) => {
          setOrganizer(id);
          setActive('organizers');
        }}
      />
    ),
    categories: <AdminCategories />,
    commission: <AdminCommission />,
    platform: <AdminPlatformReport />,
    sales: <AdminSales />,
  };
  return (
    <section className="workspace">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Area amministratore</p>
          <h1>Amministrazione della piattaforma</h1>
        </div>
      </div>
      <nav className="section-tabs" aria-label="Sezioni dell’amministrazione">
        {sections.map(({ key, label }) => (
          <Button
            key={key}
            variant={active === key ? 'primary' : 'secondary'}
            aria-pressed={active === key}
            onClick={() => setActive(key)}
          >
            {label}
          </Button>
        ))}
      </nav>
      {content[active]}
    </section>
  );
}
