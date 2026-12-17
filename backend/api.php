<?php
/**
 * NEXUS // TECH — Full REST API Backend (PHP 7.4+ / 8.x)
 * Supports PHP Built-in Server (via backend/router.php) and Apache / XAMPP (.htaccess).
 */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$rootDir   = dirname(__DIR__);
$dbFile    = __DIR__ . '/data/db.json';
$uploadDir = $rootDir . '/assets/images/uploads';

if (!is_dir($uploadDir)) {
    mkdir($uploadDir, 0775, true);
}

function respond(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function readDb(string $dbFile): array {
    if (!file_exists($dbFile)) {
        return ['categories' => [], 'products' => [], 'coupons' => [], 'orders' => [], 'users' => []];
    }
    $raw = file_get_contents($dbFile);
    $data = json_decode($raw ?: '{}', true);
    return is_array($data) ? $data : ['categories' => [], 'products' => [], 'coupons' => [], 'orders' => [], 'users' => []];
}

function writeDb(string $dbFile, array $data): void {
    $dir = dirname($dbFile);
    if (!is_dir($dir)) {
        mkdir($dir, 0775, true);
    }
    file_put_contents($dbFile, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), LOCK_EX);
}

function getJsonInput(): array {
    $raw = file_get_contents('php://input');
    if (!$raw) return [];
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

// Parse route path after /api
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$apiPos  = strpos($uriPath, '/api/');
$route   = $apiPos !== false ? substr($uriPath, $apiPos + 5) : trim($_GET['route'] ?? '', '/');
$route   = trim($route, '/');
$parts   = $route === '' ? [] : explode('/', $route);
$method  = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

$resource = $parts[0] ?? '';
$id       = isset($parts[1]) ? urldecode($parts[1]) : null;
$sub      = $parts[2] ?? null;

// 1. Health check
if ($resource === 'health' || $resource === '') {
    respond(200, [
        'ok' => true,
        'engine' => 'php',
        'version' => PHP_VERSION,
        'timestamp' => gmdate('c')
    ]);
}

$db = readDb($dbFile);

// 2. Bootstrap endpoint (storefront initial load)
if ($resource === 'bootstrap' && $method === 'GET') {
    respond(200, [
        'ok' => true,
        'categories' => $db['categories'] ?? [],
        'products' => $db['products'] ?? [],
        'coupons' => array_values(array_filter($db['coupons'] ?? [], fn($c) => !empty($c['active'])))
    ]);
}

// 3. Authentication (/api/auth/login, /api/auth/register)
if ($resource === 'auth' && $method === 'POST') {
    $body  = getJsonInput();
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $pass  = (string)($body['password'] ?? '');

    if ($id === 'login') {
        if ($email === '' || $pass === '') {
            respond(400, ['ok' => false, 'error' => 'Email and password are required.']);
        }
        $passHash = hash('sha256', $pass);
        foreach ($db['users'] ?? [] as $u) {
            if (strtolower($u['email']) === $email && ($u['passwordHash'] ?? '') === $passHash) {
                $safeUser = ['id' => $u['id'], 'name' => $u['name'], 'email' => $u['email'], 'role' => $u['role']];
                $token = base64_encode(json_encode(['uid' => $u['id'], 'role' => $u['role'], 'exp' => time() + 86400 * 7]));
                respond(200, ['ok' => true, 'user' => $safeUser, 'token' => $token]);
            }
        }
        respond(401, ['ok' => false, 'error' => 'Invalid email or password.']);
    }

    if ($id === 'register') {
        $name = trim((string)($body['name'] ?? ''));
        if ($name === '' || $email === '' || strlen($pass) < 4) {
            respond(400, ['ok' => false, 'error' => 'Name, valid email, and password (4+ chars) required.']);
        }
        foreach ($db['users'] ?? [] as $u) {
            if (strtolower($u['email']) === $email) {
                respond(409, ['ok' => false, 'error' => 'An account with this email already exists.']);
            }
        }
        $newUser = [
            'id' => 'usr-' . substr(bin2hex(random_bytes(5)), 0, 8),
            'name' => $name,
            'email' => $email,
            'passwordHash' => hash('sha256', $pass),
            'role' => 'customer'
        ];
        $db['users'][] = $newUser;
        writeDb($dbFile, $db);
        $safeUser = ['id' => $newUser['id'], 'name' => $newUser['name'], 'email' => $newUser['email'], 'role' => 'customer'];
        $token = base64_encode(json_encode(['uid' => $newUser['id'], 'role' => 'customer', 'exp' => time() + 86400 * 7]));
        respond(201, ['ok' => true, 'user' => $safeUser, 'token' => $token]);
    }
}

// 4. Image Upload (/api/upload) — supports multipart file OR JSON base64 dataUrl
if ($resource === 'upload' && $method === 'POST') {
    $allowedMime = [
        'image/png'  => 'png',
        'image/jpeg' => 'jpg',
        'image/jpg'  => 'jpg',
        'image/webp' => 'webp',
        'image/gif'  => 'gif'
    ];

    if (!empty($_FILES['file']) && $_FILES['file']['error'] === UPLOAD_ERR_OK) {
        $tmp  = $_FILES['file']['tmp_name'];
        $mime = mime_content_type($tmp) ?: ($_FILES['file']['type'] ?? '');
        if (!isset($allowedMime[$mime])) {
            respond(400, ['ok' => false, 'error' => 'Unsupported image type. Use PNG, JPG, WEBP, or GIF.']);
        }
        $ext      = $allowedMime[$mime];
        $filename = 'img-' . date('Ymd-His') . '-' . substr(bin2hex(random_bytes(4)), 0, 6) . '.' . $ext;
        $dest     = $uploadDir . '/' . $filename;
        if (!move_uploaded_file($tmp, $dest)) {
            respond(500, ['ok' => false, 'error' => 'Failed to save uploaded image.']);
        }
        respond(201, ['ok' => true, 'url' => 'assets/images/uploads/' . $filename]);
    }

    $body    = getJsonInput();
    $dataUrl = (string)($body['dataUrl'] ?? '');
    if (preg_match('#^data:(image/[a-zA-Z0-9.+-]+);base64,(.+)$#i', $dataUrl, $m)) {
        $mime = strtolower($m[1]);
        if (!isset($allowedMime[$mime])) {
            respond(400, ['ok' => false, 'error' => 'Unsupported image format. Use PNG, JPG, WEBP, or GIF.']);
        }
        $binary = base64_decode($m[2], true);
        if ($binary === false || strlen($binary) > 10 * 1024 * 1024) {
            respond(400, ['ok' => false, 'error' => 'Invalid image payload or exceeds 10MB limit.']);
        }
        $ext      = $allowedMime[$mime];
        $filename = 'img-' . date('Ymd-His') . '-' . substr(bin2hex(random_bytes(4)), 0, 6) . '.' . $ext;
        file_put_contents($uploadDir . '/' . $filename, $binary);
        respond(201, ['ok' => true, 'url' => 'assets/images/uploads/' . $filename]);
    }

    respond(400, ['ok' => false, 'error' => 'No image file or dataUrl provided.']);
}

// 5. Products CRUD & Reviews (/api/products, /api/products/:id, /api/products/:id/reviews)
if ($resource === 'products') {
    if ($method === 'GET') {
        if ($id !== null) {
            foreach ($db['products'] as $p) {
                if ($p['id'] === $id) respond(200, ['ok' => true, 'product' => $p]);
            }
            respond(404, ['ok' => false, 'error' => 'Product not found.']);
        }
        respond(200, ['ok' => true, 'products' => $db['products'] ?? []]);
    }

    if ($method === 'POST' && $id !== null && $sub === 'reviews') {
        $body   = getJsonInput();
        $author = trim((string)($body['author'] ?? 'Verified Buyer'));
        $rating = max(1, min(5, (int)($body['rating'] ?? 5)));
        $comment = trim((string)($body['comment'] ?? ''));
        if ($comment === '') {
            respond(400, ['ok' => false, 'error' => 'Review comment cannot be empty.']);
        }
        foreach ($db['products'] as &$p) {
            if ($p['id'] === $id) {
                if (!isset($p['reviews']) || !is_array($p['reviews'])) $p['reviews'] = [];
                $rev = [
                    'id' => 'rev-' . substr(bin2hex(random_bytes(4)), 0, 6),
                    'author' => $author ?: 'Verified Buyer',
                    'rating' => $rating,
                    'date' => gmdate('Y-m-d'),
                    'comment' => $comment
                ];
                array_unshift($p['reviews'], $rev);
                $prevCount = max(0, (int)($p['reviewCount'] ?? 0));
                $prevRating = (float)($p['rating'] ?? 5.0);
                $newCount = $prevCount + 1;
                $p['reviewCount'] = $newCount;
                $p['rating'] = round((($prevRating * $prevCount) + $rating) / $newCount, 1);
                writeDb($dbFile, $db);
                respond(201, ['ok' => true, 'product' => $p, 'review' => $rev]);
            }
        }
        unset($p);
        respond(404, ['ok' => false, 'error' => 'Product not found.']);
    }

    if ($method === 'POST' && $id === null) {
        $body = getJsonInput();
        $name = trim((string)($body['name'] ?? ''));
        if ($name === '') {
            respond(400, ['ok' => false, 'error' => 'Product name is required.']);
        }
        $newProd = [
            'id' => 'prod-' . substr(bin2hex(random_bytes(4)), 0, 8),
            'sku' => trim((string)($body['sku'] ?? ('NX-' . strtoupper(substr(bin2hex(random_bytes(2)), 0, 4))))),
            'name' => $name,
            'category' => (string)($body['category'] ?? 'components'),
            'brand' => trim((string)($body['brand'] ?? 'NEXUS LABS')),
            'price' => round(max(0, (float)($body['price'] ?? 0)), 2),
            'originalPrice' => round(max(0, (float)($body['originalPrice'] ?? ($body['price'] ?? 0))), 2),
            'stock' => max(0, (int)($body['stock'] ?? 0)),
            'rating' => (float)($body['rating'] ?? 5.0),
            'reviewCount' => (int)($body['reviewCount'] ?? 1),
            'featured' => !empty($body['featured']),
            'badge' => trim((string)($body['badge'] ?? '')),
            'image' => trim((string)($body['image'] ?? 'assets/images/prod-laptop.png')),
            'shortDesc' => trim((string)($body['shortDesc'] ?? '')),
            'description' => trim((string)($body['description'] ?? '')),
            'specs' => is_array($body['specs'] ?? null) ? $body['specs'] : [],
            'options' => is_array($body['options'] ?? null) ? $body['options'] : [],
            'reviews' => []
        ];
        array_unshift($db['products'], $newProd);
        writeDb($dbFile, $db);
        respond(201, ['ok' => true, 'product' => $newProd]);
    }

    if (($method === 'PUT' || $method === 'PATCH') && $id !== null) {
        $body = getJsonInput();
        foreach ($db['products'] as &$p) {
            if ($p['id'] === $id) {
                $fields = ['sku', 'name', 'category', 'brand', 'badge', 'image', 'shortDesc', 'description'];
                foreach ($fields as $f) {
                    if (array_key_exists($f, $body)) $p[$f] = trim((string)$body[$f]);
                }
                if (array_key_exists('price', $body)) $p['price'] = round(max(0, (float)$body['price']), 2);
                if (array_key_exists('originalPrice', $body)) $p['originalPrice'] = round(max(0, (float)$body['originalPrice']), 2);
                if (array_key_exists('stock', $body)) $p['stock'] = max(0, (int)$body['stock']);
                if (array_key_exists('featured', $body)) $p['featured'] = !empty($body['featured']);
                if (array_key_exists('specs', $body) && is_array($body['specs'])) $p['specs'] = $body['specs'];
                if (array_key_exists('options', $body) && is_array($body['options'])) $p['options'] = $body['options'];
                writeDb($dbFile, $db);
                respond(200, ['ok' => true, 'product' => $p]);
            }
        }
        unset($p);
        respond(404, ['ok' => false, 'error' => 'Product not found.']);
    }

    if ($method === 'DELETE' && $id !== null) {
        $before = count($db['products']);
        $db['products'] = array_values(array_filter($db['products'], fn($p) => $p['id'] !== $id));
        if (count($db['products']) === $before) {
            respond(404, ['ok' => false, 'error' => 'Product not found.']);
        }
        writeDb($dbFile, $db);
        respond(200, ['ok' => true, 'deletedId' => $id]);
    }
}

// 6. Orders (/api/orders, /api/orders/:id)
if ($resource === 'orders') {
    if ($method === 'GET') {
        if ($id !== null) {
            foreach ($db['orders'] as $o) {
                if (strcasecmp($o['id'], $id) === 0) respond(200, ['ok' => true, 'order' => $o]);
            }
            respond(404, ['ok' => false, 'error' => 'Order not found.']);
        }
        $emailFilter = strtolower(trim((string)($_GET['email'] ?? '')));
        $orders = $db['orders'] ?? [];
        if ($emailFilter !== '') {
            $orders = array_values(array_filter($orders, fn($o) => strtolower($o['customer']['email'] ?? '') === $emailFilter));
        }
        respond(200, ['ok' => true, 'orders' => $orders]);
    }

    if ($method === 'POST') {
        $body  = getJsonInput();
        $items = $body['items'] ?? [];
        if (!is_array($items) || count($items) === 0) {
            respond(400, ['ok' => false, 'error' => 'Order must contain at least one item.']);
        }

        // Verify & deduct stock
        foreach ($items as $item) {
            $pid = $item['productId'] ?? '';
            $qty = max(1, (int)($item['qty'] ?? 1));
            foreach ($db['products'] as &$p) {
                if ($p['id'] === $pid) {
                    if ((int)$p['stock'] < $qty) {
                        respond(400, ['ok' => false, 'error' => "Insufficient stock for {$p['name']} (available: {$p['stock']})."]);
                    }
                    $p['stock'] = max(0, (int)$p['stock'] - $qty);
                }
            }
            unset($p);
        }

        $orderId = 'NX-' . date('Y') . '-' . random_int(1000, 9999);
        $newOrder = [
            'id' => $orderId,
            'createdAt' => gmdate('c'),
            'status' => 'Pending',
            'customer' => [
                'name' => trim((string)($body['customer']['name'] ?? 'Guest Customer')),
                'email' => trim((string)($body['customer']['email'] ?? '')),
                'phone' => trim((string)($body['customer']['phone'] ?? '')),
                'address' => trim((string)($body['customer']['address'] ?? ''))
            ],
            'shippingMethod' => (string)($body['shippingMethod'] ?? 'standard'),
            'paymentMethod' => (string)($body['paymentMethod'] ?? 'card'),
            'couponCode' => strtoupper(trim((string)($body['couponCode'] ?? ''))),
            'subtotal' => round((float)($body['subtotal'] ?? 0), 2),
            'discount' => round((float)($body['discount'] ?? 0), 2),
            'shippingCost' => round((float)($body['shippingCost'] ?? 0), 2),
            'tax' => round((float)($body['tax'] ?? 0), 2),
            'total' => round((float)($body['total'] ?? 0), 2),
            'items' => $items
        ];
        array_unshift($db['orders'], $newOrder);
        writeDb($dbFile, $db);
        respond(201, ['ok' => true, 'order' => $newOrder]);
    }

    if (($method === 'PATCH' || $method === 'PUT') && $id !== null) {
        $body = getJsonInput();
        $newStatus = trim((string)($body['status'] ?? ''));
        foreach ($db['orders'] as &$o) {
            if ($o['id'] === $id) {
                $prevStatus = $o['status'];
                if ($newStatus !== '') {
                    // Restore stock if transitioning to Cancelled
                    if ($prevStatus !== 'Cancelled' && $newStatus === 'Cancelled') {
                        foreach ($o['items'] ?? [] as $item) {
                            foreach ($db['products'] as &$p) {
                                if ($p['id'] === ($item['productId'] ?? '')) {
                                    $p['stock'] = (int)$p['stock'] + (int)($item['qty'] ?? 1);
                                }
                            }
                            unset($p);
                        }
                    }
                    $o['status'] = $newStatus;
                }
                writeDb($dbFile, $db);
                respond(200, ['ok' => true, 'order' => $o]);
            }
        }
        unset($o);
        respond(404, ['ok' => false, 'error' => 'Order not found.']);
    }

    if ($method === 'DELETE' && $id !== null) {
        $db['orders'] = array_values(array_filter($db['orders'], fn($o) => $o['id'] !== $id));
        writeDb($dbFile, $db);
        respond(200, ['ok' => true, 'deletedId' => $id]);
    }
}

// 7. Coupons (/api/coupons, /api/coupons/:code)
if ($resource === 'coupons') {
    if ($method === 'GET') {
        respond(200, ['ok' => true, 'coupons' => $db['coupons'] ?? []]);
    }
    if ($method === 'POST') {
        $body = getJsonInput();
        $code = strtoupper(trim((string)($body['code'] ?? '')));
        if ($code === '') respond(400, ['ok' => false, 'error' => 'Coupon code is required.']);
        foreach ($db['coupons'] as $c) {
            if (strtoupper($c['code']) === $code) {
                respond(409, ['ok' => false, 'error' => 'Coupon code already exists.']);
            }
        }
        $coupon = [
            'code' => $code,
            'type' => ($body['type'] ?? 'percent') === 'fixed' ? 'fixed' : 'percent',
            'value' => max(1, (float)($body['value'] ?? 10)),
            'minSubtotal' => max(0, (float)($body['minSubtotal'] ?? 0)),
            'active' => !array_key_exists('active', $body) || !empty($body['active']),
            'description' => trim((string)($body['description'] ?? ''))
        ];
        $db['coupons'][] = $coupon;
        writeDb($dbFile, $db);
        respond(201, ['ok' => true, 'coupon' => $coupon]);
    }
    if ($method === 'PATCH' && $id !== null) {
        $body = getJsonInput();
        foreach ($db['coupons'] as &$c) {
            if (strcasecmp($c['code'], $id) === 0) {
                if (array_key_exists('active', $body)) $c['active'] = !empty($body['active']);
                writeDb($dbFile, $db);
                respond(200, ['ok' => true, 'coupon' => $c]);
            }
        }
        unset($c);
        respond(404, ['ok' => false, 'error' => 'Coupon not found.']);
    }
    if ($method === 'DELETE' && $id !== null) {
        $db['coupons'] = array_values(array_filter($db['coupons'], fn($c) => strcasecmp($c['code'], $id) !== 0));
        writeDb($dbFile, $db);
        respond(200, ['ok' => true, 'deletedCode' => $id]);
    }
}

// 8. Admin Dashboard Analytics (/api/stats)
if ($resource === 'stats' && $method === 'GET') {
    $revenue = 0.0;
    $statusCounts = ['Pending' => 0, 'Processing' => 0, 'Shipped' => 0, 'Delivered' => 0, 'Cancelled' => 0];
    foreach ($db['orders'] ?? [] as $o) {
        $st = $o['status'] ?? 'Pending';
        if (isset($statusCounts[$st])) $statusCounts[$st]++;
        if ($st !== 'Cancelled') {
            $revenue += (float)($o['total'] ?? 0);
        }
    }
    $lowStock = array_values(array_filter($db['products'] ?? [], fn($p) => (int)($p['stock'] ?? 0) <= 8));
    respond(200, [
        'ok' => true,
        'totalRevenue' => round($revenue, 2),
        'totalOrders' => count($db['orders'] ?? []),
        'totalProducts' => count($db['products'] ?? []),
        'lowStockCount' => count($lowStock),
        'statusCounts' => $statusCounts,
        'lowStockProducts' => $lowStock
    ]);
}

// 9. Database Export / Import (/api/db/export, /api/db/import)
if ($resource === 'db') {
    if ($id === 'export' && $method === 'GET') {
        $export = $db;
        unset($export['users']);
        respond(200, ['ok' => true, 'data' => $export]);
    }
    if ($id === 'import' && $method === 'POST') {
        $body = getJsonInput();
        $incoming = $body['data'] ?? null;
        if (!is_array($incoming) || !isset($incoming['products'])) {
            respond(400, ['ok' => false, 'error' => 'Invalid database backup payload.']);
        }
        $db['products'] = $incoming['products'];
        if (isset($incoming['categories'])) $db['categories'] = $incoming['categories'];
        if (isset($incoming['coupons'])) $db['coupons'] = $incoming['coupons'];
        if (isset($incoming['orders'])) $db['orders'] = $incoming['orders'];
        writeDb($dbFile, $db);
        respond(200, ['ok' => true]);
    }
}

respond(404, ['ok' => false, 'error' => "Endpoint /api/{$route} not found."]);
