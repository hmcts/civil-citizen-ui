import {Bundle} from 'models/caseProgression/bundles/bundle';

export class BundlesFormatter {

  static orderBundlesNewToOld(documentsWithDates: Bundle[]): Bundle[] {

    documentsWithDates.sort((a: Bundle, b: Bundle) => {

      return Number(b.createdOn) - Number(a.createdOn);
    });

    return documentsWithDates;
  }
}
