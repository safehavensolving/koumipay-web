/** Nouvelle catégorie de menu — portage de MenuCategoryCreateScreen (création). */
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../../components/layout/ModulePage';
import { MenuCategoryForm } from './MenuCategoryForm';
import { RestaurantPage } from './shared';

function CreateCategory({ shop }) {
  const navigate = useNavigate();
  return (
    <div className="max-w-xl mx-auto">
      <PageHeader title="Nouvelle catégorie de menu" subtitle={shop.name} backTo="/restaurant/menus" />
      <div className="bg-white border border-border rounded-2xl p-4 sm:p-5">
        <MenuCategoryForm
          shopId={shop.id}
          onCancel={() => navigate('/restaurant/menus')}
          onSaved={() => navigate('/restaurant/menus', { replace: true })}
        />
      </div>
    </div>
  );
}

export function MenuCategoryCreatePage() {
  return <RestaurantPage>{(shop) => <CreateCategory shop={shop} />}</RestaurantPage>;
}
