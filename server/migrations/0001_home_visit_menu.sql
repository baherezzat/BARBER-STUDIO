-- Keep the existing IDs for the four services that already have catalog records.
-- Set the displayed menu order explicitly, independent of D1 row order.
WITH menu(id, rank, name_ar, name_en, price, duration, category, image, desc_ar, desc_en) AS (
  VALUES
    ('fade', 1, 'قص شعر', 'Haircut', 300, 40, 'hair', 'haircut',
      'قص وتصفيف الشعر حسب الشكل اللي تختاره.', 'A haircut and finish tailored to your style.'),
    ('beard', 2, 'تهذيب الدقن', 'Beard Trim', 240, 20, 'beard', 'beard',
      'تحديد وتهذيب الدقن بالشكل اللي يناسبك.', 'A beard trim and shape tailored to you.'),
    ('hairbeard', 3, 'قص شعر ودقن', 'Haircut & Beard Trim', 500, 60, 'beard', 'haircut-beard',
      'قص وتصفيف الشعر مع تحديد وتهذيب الدقن.', 'A haircut and finish with a beard trim and shape.'),
    ('mask', 4, 'ماسكين للبشرة من اختيارك', 'Two Face Masks of Your Choice', 70, 25, 'skin', 'face-masks',
      'اختار ماسكين للبشرة من الأنواع المتاحة، سواء للترطيب أو التقشير.', 'Choose two masks from the available hydrating and exfoliating options.'),
    ('home-nail-care', 5, 'قص وترطيب وتلميع أظافر اليد والقدم', 'Hand & Foot Nail Care', 500, 60, 'nails', 'nail-care',
      'قص الأظافر وتلميعها مع ترطيب اليدين والقدمين.', 'Nail trimming and buffing, with moisturising care for both hands and feet.'),
    ('home-hot-oil', 6, 'حمام زيت للشعر', 'Hair Oil Treatment', 400, 40, 'haircare', 'hair-oil',
      'عناية بالشعر بحمام زيت.', 'A conditioning oil treatment for the hair.'),
    ('home-hair-color', 7, 'صبغة شعر', 'Hair Colouring', 400, 60, 'haircare', 'hair-colour',
      'صبغة شعر بالدرجة اللي تختارها من الألوان المتاحة.', 'Hair colouring in your choice of available shades.')
)
INSERT INTO catalog (id, item, enabled)
SELECT id, json_object(
  'id', id, 'kind', 'home', 'home', json('true'),
  'nameAr', name_ar, 'nameEn', name_en, 'price', price,
  'duration', duration, 'cat', category, 'sortOrder', rank,
  'descAr', desc_ar, 'descEn', desc_en,
  'img', 'assets/images/home-services/' || image || '.jpg'
), 1
FROM menu
WHERE 1
ON CONFLICT(id) DO UPDATE SET
  item = json_remove(json_patch(catalog.item, excluded.item), '$.archived'),
  enabled = 1,
  version = catalog.version + 1
WHERE json_extract(catalog.item, '$.kind') = 'home';

-- Archive earlier home services so prices and settings are available for recovery.
UPDATE catalog
SET item = json_set(item, '$.archived', json('true')),
    enabled = 0,
    version = version + 1
WHERE json_extract(item, '$.kind') = 'home'
  AND id NOT IN ('fade', 'beard', 'hairbeard', 'mask', 'home-nail-care', 'home-hot-oil', 'home-hair-color')
  AND COALESCE(json_extract(item, '$.archived'), 0) = 0;
