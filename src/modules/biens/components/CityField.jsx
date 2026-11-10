/**
 * Ville : liste fermée servie par le serveur (`GET /real-estate/public/cities/`,
 * gérée en back-office) + « Autre ville… » qui ouvre une saisie libre.
 */
import { useState } from 'react';
import { INPUT } from '../../../components/boutique/productForm/FormParts';

export const OTHER_CITY_OPTION = '__other__';

/** `value` = ville saisie ; bascule en saisie libre quand la ville est hors liste. */
export function CityField({ id, value, onChange, cities }) {
  const [otherMode, setOtherMode] = useState(false);
  const outOfList = Boolean(value) && cities.length > 0 && !cities.includes(value);
  const showOther = otherMode || outOfList;

  return (
    <div className="flex flex-col gap-2">
      <select
        id={id}
        value={showOther ? OTHER_CITY_OPTION : value || ''}
        onChange={(e) => {
          const choice = e.target.value;
          if (choice === OTHER_CITY_OPTION) {
            setOtherMode(true);
            if (cities.includes(value)) onChange('');
            return;
          }
          setOtherMode(false);
          onChange(choice);
        }}
        className={INPUT}
      >
        <option value="">Sélectionner une ville</option>
        {cities.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
        <option value={OTHER_CITY_OPTION}>Autre ville…</option>
      </select>
      {showOther ? (
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Nom de la ville"
          autoCapitalize="words"
          className={INPUT}
        />
      ) : null}
    </div>
  );
}
