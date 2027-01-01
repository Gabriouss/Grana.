import { Platform } from 'react-native';
import { Redirect } from 'expo-router';
import { InicioScreen } from './index';

/** A Início na web (ver lib/rota-inicio.ts). No app instalado ela continua em
 *  `(app)/index`, e este endereço só devolve para lá. */
export default function RotaInicio() {
  if (Platform.OS !== 'web') return <Redirect href="/(app)/" />;
  return <InicioScreen />;
}
