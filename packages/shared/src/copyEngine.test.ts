import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateJaccardSimilarity,
  createSeededRng,
  renderCopyBatch,
  renderNestedSpintax
} from './copyEngine.js';
import type { MentionContact } from './schemas.js';

const sampleContacts: MentionContact[] = [
  {
    id: 'mc_kopi',
    alias: 'klien_kopi',
    displayName: 'Kopi Nusantara',
    category: 'Brand',
    notes: '',
    handles: [
      { platform: 'instagram', handleWithoutAt: 'klienkopi.id' },
      { platform: 'tiktok', handleWithoutAt: '@klien_kopi' },
      { platform: 'youtube', handleWithoutAt: 'KlienKopiOfficial' }
    ],
    createdAt: 1,
    updatedAt: 1
  },
  {
    id: 'mc_no_yt',
    alias: 'kolaborator_ig',
    displayName: 'Budi Kreator',
    category: 'Kreator',
    notes: '',
    handles: [{ platform: 'instagram', handleWithoutAt: 'budi.kreator' }],
    createdAt: 1,
    updatedAt: 1
  }
];

describe('copyEngine', () => {
  it('merender nested Spintax secara deterministik dengan seed yang sama', () => {
    const template = '{Halo|Hai|Yo} {guys|semuanya|{teman|bro}}! {Cek|Intip} tips ini.';
    const first = renderNestedSpintax(template, createSeededRng('seed-123'));
    const second = renderNestedSpintax(template, createSeededRng('seed-123'));
    assert.equal(first, second);
    assert.ok(!first.includes('{') && !first.includes('}'));
  });

  it('tidak merusak variabel {{judul}} saat merender Spintax', () => {
    const out = renderNestedSpintax('{Hai|Halo} {{judul}} {{@klien_kopi}}', createSeededRng('s1'));
    assert.ok(out.includes('{{judul}}'));
    assert.ok(out.includes('{{@klien_kopi}}'));
  });

  it('melakukan 3-tier inheritance dan smart mention lintas platform', () => {
    const res = renderCopyBatch({
      globalLayer: {
        title: '{{judul}} bareng {{@klien_kopi}}',
        caption: 'Ngopi bareng {{@klien_kopi}}! Cek {{cta}} di {{akun_pengirim}}',
        firstComment: 'Follow {{@klien_kopi}} ya!'
      },
      baseVariables: {
        judul: 'Promo Kopi',
        cta: 'link di bio'
      },
      mentionContacts: sampleContacts,
      hashtagPools: [
        {
          id: 'pool_kopi',
          name: 'Kopi',
          niche: 'F&B',
          tags: ['#kopi', '#ngopi', '#barista', '#kafe', '#coffee'],
          pickCount: 3,
          createdAt: 1,
          updatedAt: 1
        }
      ],
      missingMentionPolicy: 'fallback_display_name',
      similarityThreshold: 80,
      autoTruncate: false,
      targets: [
        {
          targetId: 't_ig',
          accountId: 'acc_ig',
          accountHandle: '@droplystudio',
          platform: 'instagram',
          spintaxSeed: 'seed-ig',
          batchIndex: 1,
          hashtagPoolIds: ['pool_kopi'],
          hashtagPickCount: 2
        },
        {
          targetId: 't_tt',
          accountId: 'acc_tt',
          accountHandle: '@droply.id',
          platform: 'tiktok',
          spintaxSeed: 'seed-tt',
          batchIndex: 2,
          platformLayer: {
            mode: 'custom',
            caption: 'Versi TikTok khusus {{@klien_kopi}} #fyp'
          },
          hashtagPoolIds: ['pool_kopi'],
          hashtagPickCount: 2
        },
        {
          targetId: 't_yt',
          accountId: 'acc_yt',
          accountHandle: '@DroplyShorts',
          platform: 'youtube',
          spintaxSeed: 'seed-yt',
          batchIndex: 3,
          accountLayer: {
            mode: 'custom',
            caption: 'Versi YT akun unik bareng {{@klien_kopi}}!'
          },
          hashtagPoolIds: [],
          hashtagPickCount: 0
        }
      ]
    });

    const ig = res.targets.find((t) => t.targetId === 't_ig');
    const tt = res.targets.find((t) => t.targetId === 't_tt');
    const yt = res.targets.find((t) => t.targetId === 't_yt');

    assert.ok(ig?.resolvedCaption.includes('@klienkopi.id'));
    assert.equal(ig?.inheritedFrom, 'global');
    assert.equal(ig?.pickedHashtags.length, 2);

    assert.ok(tt?.resolvedCaption.includes('@klien_kopi'));
    assert.ok(!tt?.resolvedCaption.includes('@@klien_kopi'));
    assert.equal(tt?.inheritedFrom, 'platform');
    assert.ok(tt?.warnings.some((w) => w.includes('checklist manual')));

    assert.ok(yt?.resolvedCaption.includes('@KlienKopiOfficial'));
    assert.equal(yt?.inheritedFrom, 'account');
    assert.equal(res.hasBlockers, false);
  });

  it('mendeteksi missing mention & memblokir saat policy block aktif', () => {
    const res = renderCopyBatch({
      globalLayer: {
        title: 'Tes',
        caption: 'Collab bareng {{@kolaborator_ig}} dan {{@tidak_ada}}',
        firstComment: ''
      },
      baseVariables: {},
      mentionContacts: sampleContacts,
      hashtagPools: [],
      missingMentionPolicy: 'block',
      similarityThreshold: 80,
      autoTruncate: false,
      targets: [
        {
          targetId: 't_yt_miss',
          accountId: 'acc_yt',
          accountHandle: '@DroplyShorts',
          platform: 'youtube',
          spintaxSeed: 'seed-miss',
          batchIndex: 1,
          hashtagPoolIds: [],
          hashtagPickCount: 0
        }
      ]
    });

    const target = res.targets[0];
    assert.ok(target);
    assert.equal(target.missingMentions.length, 2);
    assert.equal(target.canPublish, false);
    assert.equal(res.hasBlockers, true);
  });

  it('menghitung skor kemiripan Jaccard dengan benar', () => {
    const same = calculateJaccardSimilarity('Tips editing cepat buat kamu', 'Tips editing cepat buat kamu');
    assert.equal(same, 100);
    const diff = calculateJaccardSimilarity('Ngopi santai di Bandung pagi ini', 'Tutorial coding React TypeScript');
    assert.equal(diff, 0);
  });

  it('melakukan auto-truncate aman ketika melebihi batas karakter platform', () => {
    const longCaption = 'Kata panjang '.repeat(260);
    const res = renderCopyBatch({
      globalLayer: {
        title: 'J'.repeat(130),
        caption: longCaption,
        firstComment: ''
      },
      baseVariables: {},
      mentionContacts: [],
      hashtagPools: [],
      missingMentionPolicy: 'fallback_display_name',
      similarityThreshold: 90,
      autoTruncate: true,
      targets: [
        {
          targetId: 't_ig_trunc',
          accountId: 'acc_ig',
          accountHandle: '@ig',
          platform: 'instagram',
          spintaxSeed: 's-trunc',
          batchIndex: 1,
          hashtagPoolIds: [],
          hashtagPickCount: 0
        }
      ]
    });
    const target = res.targets[0];
    assert.ok(target);
    assert.equal(target.wasTruncated, true);
    assert.ok(target.charLength <= 2200);
    assert.equal(target.canPublish, true);
  });

  it('tidak menambahkan hashtag pool yang sudah ada dalam caption', () => {
    const [target] = renderCopyBatch({
      globalLayer: { title: '', caption: 'Edukasi (#Kopi)', firstComment: '' },
      hashtagPools: [{ id: 'coffee', name: 'Kopi', tags: ['#kopi', '#belajar', '#Belajar'], createdAt: 1, updatedAt: 1 }],
      targets: [{ targetId: 't', accountId: 'a', accountHandle: '@ig', platform: 'instagram', spintaxSeed: 's', hashtagPoolIds: ['coffee'], hashtagPickCount: 3 }]
    }).targets;
    assert.deepEqual(target?.pickedHashtags, ['#belajar']);
    assert.equal(target?.hashtagCount, 2);
  });

});
