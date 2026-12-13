import { useState } from 'react';
import { Button } from '@eventflow/ui';
import { AdminCategories } from './admin-categories';
import { AdminCommission } from './admin-commission';
import { AdminEvents } from './admin-events';
import { AdminOrganizers } from './admin-organizers';

const sections = [
  { key: 'organizers', label: 'Organizzatori', content: <AdminOrganizers /> },
  { key: 'events', label: 'Eventi', content: <AdminEvents /> },
  { key: 'categories', label: 'Categorie di evento', content: <AdminCategories /> },
  { key: 'commission', label: 'Commissione', content: <AdminCommission /> },
] as const;

/** Web Amministratore: organizzatori, eventi della piattaforma, categorie di evento e commissione. */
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
