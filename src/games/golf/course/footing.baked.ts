import { course } from './index';
import { buildCourse } from './build';

/** Stamp the same collision surface in every room. Production samples the 18 holes at build time. */
export default () => buildCourse(course);
