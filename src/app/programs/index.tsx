import { Redirect } from 'expo-router';

/** Programs near you moved into Resources → Find & join (older links land there). */
export default function Programs() {
  return <Redirect href={{ pathname: '/resources', params: { part: 'find' } }} />;
}
