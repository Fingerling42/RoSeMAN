import { shownProfile } from './profile-visibility.js';

const base = {
  ready_cid: 'bafyV1',
  description: 'Balcony, 5th floor',
  images: ['bafyA', 'bafyB'],
};

describe('shownProfile', () => {
  it('shows the ready version as is', () => {
    expect(shownProfile(base, false)).toEqual({
      description: 'Balcony, 5th floor',
      images: ['bafyA', 'bafyB'],
      hidden: false,
    });
  });

  it('shows nothing before the first version is pinned', () => {
    expect(shownProfile({ ...base, ready_cid: null }, false)).toEqual({
      description: '',
      images: [],
      hidden: false,
    });
  });

  it('hides the version a moderator took down', () => {
    expect(shownProfile({ ...base, hidden_cid: 'bafyV1' }, false)).toEqual({
      description: '',
      images: [],
      hidden: true,
    });
  });

  it('shows a newer version from the owner again', () => {
    expect(
      shownProfile(
        { ...base, ready_cid: 'bafyV2', hidden_cid: 'bafyV1' },
        false,
      ).hidden,
    ).toBe(false);
  });

  it('drops a single hidden photo and keeps the rest', () => {
    expect(
      shownProfile({ ...base, hidden_images: ['bafyA'] }, false).images,
    ).toEqual(['bafyB']);
  });

  it('hides every version of a banned owner', () => {
    expect(shownProfile({ ...base, ready_cid: 'bafyV9' }, true).hidden).toBe(
      true,
    );
  });
});
