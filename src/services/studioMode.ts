import { router } from 'expo-router';

import { useStudio } from '@/store/useStudio';

import { switchRole } from './roles';

/** Switch this device to Studio, the creator role (setting up a creator profile the first time). */
export function enterStudio() {
  if (!useStudio.getState().profile) {
    router.push('/studio/setup');
    return;
  }
  switchRole('creator');
}
