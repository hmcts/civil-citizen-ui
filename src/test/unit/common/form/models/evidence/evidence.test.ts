import {Evidence, INIT_ROW_COUNT} from 'form/models/evidence/evidence';
import {EvidenceItem} from 'form/models/evidence/evidenceItem';
import {ClaimDetails} from 'form/models/claim/details/claimDetails';
import {EvidenceType} from 'models/evidence/evidenceType';

describe('Evidence', () => {
  describe('setRows', () => {
    it('should not add any rows when countRow is not provided', () => {
      const evidence = new Evidence('', []);

      evidence.setRows();

      expect(evidence.evidenceItem).toEqual([]);
    });

    it('should not throw when evidenceItem is missing', () => {
      const evidence = new Evidence();
      evidence.evidenceItem = undefined;

      evidence.setRows(1);

      expect(evidence.evidenceItem).toBeUndefined();
    });
  });

  describe('buildForm', () => {
    it('should top up evidence rows to the initial row count', () => {
      const claimDetails = new ClaimDetails();
      claimDetails.evidence = new Evidence('comment', [new EvidenceItem(EvidenceType.PHOTO, 'photo')]);

      Evidence.buildForm(claimDetails);

      expect(claimDetails.evidence.evidenceItem).toHaveLength(INIT_ROW_COUNT);
      expect(claimDetails.evidence.evidenceItem?.[0]).toEqual(new EvidenceItem(EvidenceType.PHOTO, 'photo'));
    });
  });
});
