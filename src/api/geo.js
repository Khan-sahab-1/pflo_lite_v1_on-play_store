import client from './client';

// Country / state / city lists rarely change, so cache them for the app session.
const cache = new Map();

async function cached(key, url, params) {
  if (cache.has(key)) return cache.get(key);
  const promise = client
    .get(url, { params })
    .then(({ data }) => (Array.isArray(data) ? data : []))
    .catch(err => {
      cache.delete(key); // let the next attempt retry
      throw err;
    });
  cache.set(key, promise);
  return promise;
}

export const geoApi = {
  /** [{ code: 'IN', name: 'India' }, ...] */
  countries: () => cached('countries', '/geo/countries'),

  /** [{ code: 'INR', name: 'Indian Rupee' }, ...] */
  currencies: () => cached('currencies', '/geo/currencies'),

  /** States of a country (name or ISO code). */
  states: country =>
    country
      ? cached(`states:${country.toLowerCase()}`, '/geo/states', { country })
      : Promise.resolve([]),

  /** Cities of a state (names or codes). */
  cities: (country, state) =>
    country && state
      ? cached(`cities:${country.toLowerCase()}:${state.toLowerCase()}`, '/geo/cities', {
          country,
          state,
        })
      : Promise.resolve([]),
};

export default geoApi;
