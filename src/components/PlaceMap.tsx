import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MapPin } from 'lucide-react';

export interface PlaceLocation {
  lat: number;
  lng: number;
  formattedAddress: string;
  placeId?: string;
  viewport?: {
    low: { lat: number; lng: number };
    high: { lat: number; lng: number };
  };
}

interface PlaceMapProps {
  placeName: string;
  initialLocation: PlaceLocation | null;
  hasMapsKey: boolean;
  quotaExceeded: boolean;
  onQuotaExceeded: () => void;
}

function MapViewportSync({ location }: { location: PlaceLocation }) {
  const map = useMap();

  useEffect(() => {
    if (!map) {
      return;
    }

    if (location.viewport) {
      map.fitBounds(
        {
          south: location.viewport.low.lat,
          west: location.viewport.low.lng,
          north: location.viewport.high.lat,
          east: location.viewport.high.lng,
        },
        24,
      );
    } else {
      map.panTo({ lat: location.lat, lng: location.lng });
      map.setZoom(11);
    }
  }, [
    map,
    location.lat,
    location.lng,
    location.viewport?.low.lat,
    location.viewport?.low.lng,
    location.viewport?.high.lat,
    location.viewport?.high.lng,
  ]);

  return null;
}

export function PlaceMap({
  placeName,
  initialLocation,
  hasMapsKey,
  quotaExceeded,
  onQuotaExceeded,
}: PlaceMapProps) {
  const [resolvedLocation, setResolvedLocation] = useState<PlaceLocation | null>(initialLocation);
  const [lookupFailed, setLookupFailed] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [markerRef, marker] = useAdvancedMarkerRef();
  const placesLib = useMapsLibrary('places');

  const lastSearchedRef = useRef<string>('');
  const onQuotaExceededRef = useRef(onQuotaExceeded);
  onQuotaExceededRef.current = onQuotaExceeded;

  useEffect(() => {
    setResolvedLocation(initialLocation);
    setLookupFailed(false);
    setInfoOpen(false);
  }, [
    placeName,
    initialLocation?.lat,
    initialLocation?.lng,
    initialLocation?.formattedAddress,
  ]);

  // Fallback client lookup via Places API (New) only if server Geocoding returned null
  useEffect(() => {
    if (initialLocation || !hasMapsKey || quotaExceeded || !placesLib || !placeName.trim()) {
      return;
    }

    const requestKey = placeName.trim().toLowerCase();
    if (lastSearchedRef.current === requestKey) {
      return;
    }

    let cancelled = false;

    const resolveViaPlaces = async () => {
      try {
        const { Place } = placesLib;
        const { places } = await Place.searchByText({
          textQuery: placeName,
          fields: ['id', 'displayName', 'formattedAddress', 'location', 'viewport'],
          maxResultCount: 1,
        });

        if (cancelled) {
          return;
        }
        lastSearchedRef.current = requestKey;

        const first = places?.[0];
        if (first?.location) {
          const lat = first.location.lat();
          const lng = first.location.lng();
          const vp = first.viewport;
          const sw = vp?.getSouthWest();
          const ne = vp?.getNorthEast();

          setResolvedLocation({
            lat,
            lng,
            formattedAddress: first.formattedAddress || first.displayName || placeName,
            placeId: first.id,
            viewport:
              sw && ne
                ? {
                    low: { lat: sw.lat(), lng: sw.lng() },
                    high: { lat: ne.lat(), lng: ne.lng() },
                  }
                : undefined,
          });
        } else {
          setLookupFailed(true);
        }
      } catch (err) {
        if (cancelled) {
          return;
        }
        lastSearchedRef.current = requestKey;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('429') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT')
        ) {
          onQuotaExceededRef.current();
        }
        setLookupFailed(true);
      }
    };

    void resolveViaPlaces();

    return () => {
      cancelled = true;
    };
  }, [initialLocation, hasMapsKey, quotaExceeded, placesLib, placeName]);

  if (!hasMapsKey || quotaExceeded || lookupFailed) {
    return (
      <div className="h-[260px] sm:h-[290px] w-full rounded-lg border border-neutral-200 bg-neutral-50 flex flex-col items-center justify-center p-6 text-center">
        <MapPin className="w-6 h-6 text-neutral-400 mb-2" aria-hidden="true" />
        <p className="text-sm font-medium text-neutral-700">{placeName}</p>
        <p className="text-xs text-neutral-500 mt-1">
          {quotaExceeded
            ? 'Map preview paused due to quota limit.'
            : 'Map preview unavailable for this query.'}
        </p>
      </div>
    );
  }

  if (!resolvedLocation) {
    return (
      <div className="h-[260px] sm:h-[290px] w-full rounded-lg border border-neutral-200 bg-neutral-50 flex flex-col items-center justify-center p-6 text-center animate-pulse motion-reduce:animate-none">
        <MapPin className="w-5 h-5 text-neutral-400 mb-2" aria-hidden="true" />
        <p className="text-xs text-neutral-500">Locating {placeName} on map...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <div className="h-[260px] sm:h-[290px] w-full rounded-lg overflow-hidden border border-neutral-200 bg-neutral-100">
        <GoogleMap
          key={`${resolvedLocation.lat},${resolvedLocation.lng}`}
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={{ lat: resolvedLocation.lat, lng: resolvedLocation.lng }}
          defaultZoom={11}
          gestureHandling="cooperative"
          mapTypeControl={false}
          streetViewControl={false}
          className="w-full h-full"
        >
          <MapViewportSync location={resolvedLocation} />
          <AdvancedMarker
            ref={markerRef}
            position={{ lat: resolvedLocation.lat, lng: resolvedLocation.lng }}
            title={resolvedLocation.formattedAddress}
            onClick={() => setInfoOpen((open) => !open)}
          >
            <Pin background="#0a0a0a" borderColor="#0a0a0a" glyphColor="#ffffff" />
          </AdvancedMarker>
          {infoOpen && marker && (
            <InfoWindow
              anchor={marker}
              maxWidth={220}
              onCloseClick={() => setInfoOpen(false)}
            >
              <div className="text-xs text-neutral-800 pr-1">
                <p className="font-semibold text-neutral-950">{placeName}</p>
                <p className="text-neutral-600 mt-0.5">{resolvedLocation.formattedAddress}</p>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>
      <p className="mt-2 text-xs text-neutral-500 truncate">
        {resolvedLocation.formattedAddress}
      </p>
    </div>
  );
}
