import { defineServer } from '@platform';
import { voyage } from '@platform/kits';
import { shared, plan } from './shared';

export default defineServer(shared, voyage(plan, shared));
