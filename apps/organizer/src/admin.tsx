import { useState } from 'react';
import { Button } from '@eventflow/ui';
import { AdminCategories } from './admin-categories';
import { AdminCommission } from './admin-commission';
import { AdminEvents } from './admin-events';
import { AdminOrganizers } from './admin-organizers';
import { AdminPlatformReport, AdminSales } from './admin-reports';

const sections = [
  { key: 'organizers', label: 'Organizzatori', content: <AdminOrganizers /> },
  { key: 'events', label: 'Eventi', content: <AdminEvents /> },
  { key: 'categories', label: 'Categorie di evento', content: <AdminCategories /> },
  { key: 'commission', label: 'Commissione', content: <AdminCommission /> },
  { key: 'platform', label: 'Cruscotto', content: <AdminPlatformReport /> },
  { key: 'sales', label: 'Vendite', content: <AdminSales /> },
] as const;

/** Web Amministratore: organizzatori, eventi, categorie di evento, commissione e cruscotti. */
export default function AdminPage() {
  const [active, setActive] = useState<(typeof sections)[number]['key']>('organizers');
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
      {sections.find(({ key }) => key === active)?.content}
    </section>
  );
}
