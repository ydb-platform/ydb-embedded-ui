import {registerKeysets} from '../../../utils/i18n';

import en from './en.json';
import ru from './ru.json';

const COMPONENT = 'ydb-tenants-table';

export default registerKeysets(COMPONENT, {en, ru: {...en, ...ru}});
