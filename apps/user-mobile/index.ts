import { registerRootComponent } from 'expo';
import App from './src/App';
import { registerUserBackgroundPushHandler } from './src/lib/pushNotifications';

registerUserBackgroundPushHandler();
registerRootComponent(App);
