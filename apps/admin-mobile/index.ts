import { registerRootComponent } from 'expo';
import App from './src/App';
import { registerAdminBackgroundPushHandler } from './src/lib/pushNotifications';

registerAdminBackgroundPushHandler();
registerRootComponent(App);
