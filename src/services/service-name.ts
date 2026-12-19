import type { Service, ServiceState } from '../manifest/manifest.interface.ts';

const STATE_NOTES: Record<ServiceState, string> = {
    missing: ' (not downloaded)',
    'no-manifest': ' (no myhome.yaml)',
    invalid: ' (broken myhome.yaml)',
    ready: '',
};

/** The title with a note when the service can't be used yet */
export function getServiceName({ title, state }: Service): string {
    return title + STATE_NOTES[state];
}
