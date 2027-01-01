# LOCATION SERVICES EVALUATION

**Status:** Decision support only; no provider or service has been selected or provisioned.  
**Frontend evidence:** Leaflet is already used. `src/components/maps/LocationPickerMap.tsx` calls the public Nominatim endpoint directly and uses the standard OpenStreetMap raster tile endpoint; `src/components/maps/DonationsOverviewMap.tsx` also uses the standard OSM tile endpoint. The existing browser code therefore exposes map requests to third parties and requires a frontend change to replace provider URLs/configuration.

## Decision summary

The public OSM Foundation Nominatim and tile endpoints are community services with usage policies and no production service-level commitment. They are suitable for development and limited compliant use, but are not a dependable production service commitment for an application whose traffic, commercial status, and privacy needs are unknown. Do not treat “OpenStreetMap data is open” as permission to consume public infrastructure without limit.

A hosted provider is the practical default to evaluate first if the owner wants managed geocoding and tiles. The shortlist below is not an endorsement: compare contractual service level, data handling, billing, attribution and actual traffic against the product’s needs. Self-hosting should be considered only when control/privacy or predictable scale warrants the continuing operational load.

## Requirements from the existing frontend

- Geocoding is a user-triggered address search, not an autocomplete flow. Preserve this behavior if public Nominatim remains under consideration.
- Map display uses Leaflet, so a raster tile service compatible with Leaflet is the lowest-change path. A vector/style-based service may require a different rendering integration.
- The map displays organization/donation locations. Precise coordinates and address text may be sensitive. Define whether exact locations can be sent to third parties and when a user’s location is revealed to another user.
- The frontend currently embeds provider endpoints. Any API key placed in browser configuration is public. Restrict it by allowed web origin, API/product, and quota where the provider supports that; never treat a browser key as a secret.
- Current project configuration exposes `VITE_API_BASE_URL`; it does not establish a configurable map/geocoder provider. Switching providers requires a frontend change, or a deliberately designed proxy that still needs a justified backend requirement.

## Provider and hosting options

| Option | Availability and limits | Licensing, attribution and storage | Cost and operational fit | Assessment |
|---|---|---|---|---|
| Public Nominatim | The public endpoint asks for no more than 1 request/second for the application, identification via valid Referer or User-Agent, caching, and the ability to switch. It disallows client-side autocomplete and systematic/bulk use. There is no guaranteed SLA and access may be restricted. | Visible attribution; OSM data is ODbL. Do not send confidential or personal data to the public service. | No provider invoice, but has strict shared-capacity usage terms and no support/SLA. App-wide request control is difficult when browsers call directly. | Development or carefully limited user-triggered lookups only. Do not freeze as production dependency without a usage and policy review. [Usage policy](https://operations.osmfoundation.org/policies/nominatim/) |
| Public OSM raster tiles | Best-effort service, no SLA, and may block access. Browser map pans/zooms generate tile traffic. Policy requires attribution, suitable identification, honoring cache headers (or at least seven days if absent), and prohibits bulk/offline prefetching. | OSM attribution and ODbL data terms apply. Do not remove attribution. | No provider invoice, but the Foundation asks commercial/donation-backed services to avoid relying on its tile servers. | Not a production guarantee. [Tile policy](https://operations.osmfoundation.org/policies/tiles/) |
| Hosted OSM-backed services (for example LocationIQ, Geoapify, Stadia Maps) | Managed APIs/tiles, published quotas and paid tiers. Capabilities and endpoint compatibility vary. Confirm current quotas, rate limits, support and contractual SLA for the selected plan. | OSM attribution/data conditions still apply. Provider terms govern API-result caching, tile caching, keys and commercial use. Some free tiers have use restrictions or required provider attribution. | Less operations burden than self-hosting; cost depends on geocoding calls and rendered tiles/map views. Leaflet-compatible options may preserve the map library, but replacing hardcoded URLs still needs frontend work. | Best first category to quote/test once traffic and privacy constraints are known. Do not assume a Nominatim-compatible URL or drop-in behavior without checking exact API response and license. See [LocationIQ plans](https://locationiq.com/pricing), [Geoapify plans](https://www.geoapify.com/pricing/), and [Stadia Maps plans](https://stadiamaps.com/pricing/). |
| MapTiler Cloud | Managed raster/vector map services with plan-specific quotas and support. | The free plan is restricted to non-commercial use and R&D for commercial products; inspect paid-plan attribution, data and caching rules. | Published paid plans; costs/allowances can change. | Candidate if map styling/tiles matter and a paid plan is acceptable. Existing Leaflet use may need integration changes for chosen product. [Plans](https://www.maptiler.com/cloud/pricing/) and [terms](https://www.maptiler.com/terms/cloud/). |
| Mapbox | Managed maps and geocoding with SKU-based pricing. | Temporary geocoding results may not be stored/cached; permanent results are separately licensed and have limitations on use and redistribution. | Usage-based prices and quota tiers; budget requires map loads and geocoding volume. | Viable if its ecosystem is deliberately selected. Storage restrictions and current Leaflet integration must be checked. [Pricing](https://www.mapbox.com/pricing) and [geocoding](https://www.mapbox.com/geocoding). |
| Google Maps Platform | Managed maps/geocoding, usage-based SKUs and billing controls. | Geocoding policies limit storage/caching, with service-specific exceptions. Maps and Google-derived data have usage/display restrictions; do not mix data/providers without legal review. | Usage-based billing; alerts and quotas should be configured. | Viable if the owner accepts Google terms and the map integration changes required. Confirm exact current SKU rates and regional billing before approval. [Pricing](https://developers.google.com/maps/billing-and-pricing/pricing) and [geocoding policies](https://developers.google.com/maps/documentation/geocoding/policies). |
| Self-hosted Nominatim | Operator controls availability and request limits, subject to own capacity and data-update process. | OSM attribution and ODbL obligations remain. Operator owns privacy, security, patching, monitoring, replication/update and backups. | No per-request vendor invoice, but material compute, disk, network and engineering costs. Official installation guidance notes PostgreSQL/PostGIS and substantial resources; a planet-scale install is far larger than a regional extract. | Do not choose just to avoid API fees. Consider only after a region, traffic, uptime, update cadence and operator are confirmed. [Installation guidance](https://nominatim.org/release-docs/latest/admin/Installation/). |

Prices and plan terms are changeable. Provider pages are a discovery snapshot, not a quote or legal approval. Confirm the exact plan, regional pricing, commercial eligibility, limits, support/SLA, data processing agreement and termination/export terms at procurement time.

## Production controls regardless of provider

1. Set request, map-load and spend quotas/alerts; define a hard behavior on quota exhaustion (e.g. retain manual address entry and show a clear map-unavailable state).
2. Keep address search user initiated, debounce duplicate submissions, and cache only as the provider contract permits. Add app-wide rate limiting if requests pass through the backend; avoid building a proxy solely to hide a browser key.
3. Restrict browser keys by allowed origin and enabled APIs. A browser key is visible to users. Keep server credentials, if any, in the approved secrets manager.
4. Preserve provider-required attribution in all map states, including mobile, modal and error views. Check attribution for geocoder results separately from tiles.
5. Minimize data sent: avoid including names, phone numbers, donation descriptions or other personal data in geocoding queries. Decide whether exact coordinates may be sent to the provider.
6. Document retention and deletion for geocoding inputs/results, tile logs and provider analytics. Review provider subprocessors, processing region, telemetry, and DPA/privacy terms.
7. Validate geocoder output and allow a user to correct/pin a location. A geocoded address is not proof of a safe pickup location.
8. Test provider failure, rate-limit response, key restriction, invalid address, network loss, and attribution rendering.

## Owner inputs needed to select a service

- Expected monthly and peak daily map views, address searches, and simultaneous users; expected growth.
- Whether the service is commercial, donation-funded, nonprofit, or a mix for provider-plan eligibility.
- Countries/regions of operation and whether India-only coverage is sufficient.
- Whether precise addresses/coordinates may leave the application and which user roles can see them.
- Required availability/support response and acceptable provider outage behavior.
- Monthly spending ceiling and billing owner.
- Provider data-retention, processing-region, DPA and attribution constraints.
- Whether the owner accepts a frontend change to make provider configuration explicit.

## Recommendation

Keep the existing Leaflet capability as a compatibility constraint, but do not freeze the public OSM endpoints as production services. First obtain volume, privacy and commercial-use answers. Then compare a Leaflet-compatible hosted service on current plan terms; reserve self-hosting for a demonstrated control or scale need. The selected provider and limits remain provisional until the infrastructure owner confirms account/billing ownership and the product owner approves location disclosure and privacy behavior.
