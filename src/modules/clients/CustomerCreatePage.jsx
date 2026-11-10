/** Nouveau client (KOUMI PAI `CustomerCreateScreen`) — `?nom=` pré-remplit le nom. */
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppCard } from '../../components/ui';
import { ModulePage, PageHeader } from '../../components/layout/ModulePage';
import { CustomerForm } from './CustomerForm';

function CustomerCreate() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  return (
    <div className="max-w-xl mx-auto">
      <PageHeader title="Nouveau client" subtitle="Créer un client manuellement" backTo="/customers" />
      <AppCard padding={20}>
        <CustomerForm
          initialName={params.get('nom') || ''}
          onCreated={(customer) => navigate(`/customers/${customer.id}`, { replace: true })}
        />
      </AppCard>
    </div>
  );
}

export function CustomerCreatePage() {
  return <ModulePage>{() => <CustomerCreate />}</ModulePage>;
}
