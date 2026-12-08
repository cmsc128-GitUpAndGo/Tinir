import { Stack } from 'expo-router';

/** Auth routes share a stack so pushing privacy or resend from registration keeps form state and back history. */
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
