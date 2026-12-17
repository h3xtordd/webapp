<?php
declare(strict_types=1);
ini_set('display_errors', '0');
error_reporting(E_ALL);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('Cache-Control: no-store, no-cache, must-revalidate');

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$hostOrigin = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? 'localhost');
if ($origin !== '' && $origin === $hostOrigin) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
}
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Nexus-Client');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$rootDir   = dirname(__DIR__);
$dataDir   = __DIR__ . '/data';
$dbFile    = $dataDir . '/db.json';
$secretFile = $dataDir . '/.secret.key';
$rateFile  = $dataDir . '/.ratelimit.json';
$uploadDir = $rootDir . '/assets/images/uploads';

if (!is_dir($dataDir)) {
    mkdir($dataDir, 0700, true);
}
if (!is_dir($uploadDir)) {
    mkdir($uploadDir, 0755, true);
}

function respond(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function base64UrlEncode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64UrlDecode(string $data): string {
    $remainder = strlen($data) % 4;
    if ($remainder > 0) {
        $data .= str_repeat('=', 4 - $remainder);
    }
    $decoded = base64_decode(strtr($data, '-_', '+/'), true);
    return $decoded === false ? '' : $decoded;
}

function getSecretKey(string $secretFile): string {
    if (is_file($secretFile)) {
        $existing = trim((string)file_get_contents($secretFile));
        if (strlen($existing) >= 64) {
            return $existing;
        }
    }
    $secret = bin2hex(random_bytes(32));
    file_put_contents($secretFile, $secret, LOCK_EX);
    @chmod($secretFile, 0600);
    return $secret;
}

function hashPasswordPbkdf2(string $password, ?string $saltHex = null, int $iterations = 100000): string {
    $salt = $saltHex ?? bin2hex(random_bytes(16));
    $dk = hash_pbkdf2('sha256', $password, $salt, $iterations, 64, false);
    return "pbkdf2:{$iterations}:{$salt}:{$dk}";
}

function verifyPasswordHash(string $password, string $stored): bool {
    if (strpos($stored, 'pbkdf2:') === 0) {
        $parts = explode(':', $stored);
        if (count($parts) !== 4) return false;
        $iters = max(1000, (int)$parts[1]);
        $salt  = $parts[2];
        $expected = $parts[3];
        $actual = hash_pbkdf2('sha256', $password, $salt, $iters, 64, false);
        return hash_equals($expected, $actual);
    }
    if (strlen($stored) === 64 && ctype_xdigit($stored)) {
        return hash_equals($stored, hash('sha256', $password));
    }
    return password_verify($password, $stored);
}

function passwordVersionTag(string $passwordHash): string {
    return substr(hash('sha256', $passwordHash), 0, 12);
}

function issueToken(array $user, string $secret): string {
    $ttl = ($user['role'] ?? 'customer') === 'admin' ? 7200 : 86400;
    $header = base64UrlEncode(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $payload = base64UrlEncode(json_encode([
        'uid'  => $user['id'],
        'email' => $user['email'],
        'role' => $user['role'],
        'pwv'  => passwordVersionTag((string)($user['passwordHash'] ?? '')),
        'iat'  => time(),
        'exp'  => time() + $ttl,
        'jti'  => bin2hex(random_bytes(8))
    ]));
    $sig = base64UrlEncode(hash_hmac('sha256', "{$header}.{$payload}", $secret, true));
    return "{$header}.{$payload}.{$sig}";
}

function getAuthorizationToken(): string {
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if ($header === '' && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        $header = $headers['Authorization'] ?? $headers['authorization'] ?? '';
    }
    if (preg_match('~^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$~', trim($header), $m)) {
        return $m[1];
    }
    return '';
}

function authenticateUser(array $db, string $secret): ?array {
    $token = getAuthorizationToken();
    if ($token === '') return null;
    $parts = explode('.', $token);
    if (count($parts) !== 3) return null;
    [$h, $p, $s] = $parts;
    $expectedSig = base64UrlEncode(hash_hmac('sha256', "{$h}.{$p}", $secret, true));
    if (!hash_equals($expectedSig, $s)) return null;
    $claims = json_decode(base64UrlDecode($p), true);
    if (!is_array($claims)) return null;
    if (empty($claims['uid']) || empty($claims['exp']) || (int)$claims['exp'] < time()) return null;
    foreach ($db['users'] ?? [] as $u) {
        if ($u['id'] === $claims['uid']) {
            if (($claims['pwv'] ?? '') !== passwordVersionTag((string)($u['passwordHash'] ?? ''))) {
                return null;
            }
            return $u;
        }
    }
    return null;
}

function requireAuth(array $db, string $secret): array {
    $u = authenticateUser($db, $secret);
    if ($u === null) {
        respond(401, ['ok' => false, 'error' => 'Authentication required or session expired.']);
    }
    return $u;
}

function requireAdmin(array $db, string $secret): array {
    $u = requireAuth($db, $secret);
    if (($u['role'] ?? '') !== 'admin') {
        respond(403, ['ok' => false, 'error' => 'Administrator privileges required.']);
    }
    return $u;
}

function enforceCsrfHeader(string $method): void {
    if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
        $hdr = $_SERVER['HTTP_X_NEXUS_CLIENT'] ?? '';
        if ($hdr !== '1') {
            respond(403, ['ok' => false, 'error' => 'Forbidden cross-origin request.']);
        }
    }
}

function checkLoginRateLimit(string $rateFile, string $ip): void {
    $window = 600;
    $maxAttempts = 5;
    $now = time();
    $records = is_file($rateFile) ? (json_decode((string)file_get_contents($rateFile), true) ?: []) : [];
    $attempts = array_values(array_filter($records[$ip] ?? [], fn($ts) => ($now - (int)$ts) < $window));
    if (count($attempts) >= $maxAttempts) {
        $retryAfter = $window - ($now - (int)$attempts[0]);
        header('Retry-After: ' . max(1, $retryAfter));
        respond(429, ['ok' => false, 'error' => 'Too many failed sign-in attempts. Please wait 10 minutes.']);
    }
}

function recordLoginAttempt(string $rateFile, string $ip, bool $success): void {
    $window = 600;
    $now = time();
    $records = is_file($rateFile) ? (json_decode((string)file_get_contents($rateFile), true) ?: []) : [];
    foreach ($records as $k => $list) {
        $filtered = array_values(array_filter(is_array($list) ? $list : [], fn($ts) => ($now - (int)$ts) < $window));
        if (empty($filtered)) {
            unset($records[$k]);
        } else {
            $records[$k] = $filtered;
        }
    }
    if ($success) {
        unset($records[$ip]);
    } else {
        $records[$ip][] = $now;
    }
    file_put_contents($rateFile, json_encode($records), LOCK_EX);
}

function readDb(string $dbFile): array {
    if (!is_file($dbFile)) {
        return ['categories' => [], 'products' => [], 'coupons' => [], 'orders' => [], 'users' => []];
    }
    $fp = fopen($dbFile, 'rb');
    if (!$fp) {
        return ['categories' => [], 'products' => [], 'coupons' => [], 'orders' => [], 'users' => []];
    }
    flock($fp, LOCK_SH);
    $raw = stream_get_contents($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    $data = json_decode($raw ?: '{}', true);
    return is_array($data) ? $data : ['categories' => [], 'products' => [], 'coupons' => [], 'orders' => [], 'users' => []];
}

function writeDb(string $dbFile, array $data): void {
    $tmp = $dbFile . '.tmp.' . bin2hex(random_bytes(4));
    $encoded = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    file_put_contents($tmp, $encoded, LOCK_EX);
    rename($tmp, $dbFile);
}

function getJsonInput(int $maxBytes = 8388608): array {
    $raw = file_get_contents('php://input', false, null, 0, $maxBytes + 1);
    if ($raw === false || $raw === '') return [];
    if (strlen($raw) > $maxBytes) {
        respond(413, ['ok' => false, 'error' => 'Payload too large.']);
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function cleanText($val, int $maxLen = 300): string {
    $s = trim(strip_tags((string)($val ?? '')));
    return mb_substr($s, 0, $maxLen);
}

function maskOrderForPublic(array $order): array {
    $masked = $order;
    $email = (string)($order['customer']['email'] ?? '');
    $atPos = strpos($email, '@');
    $maskedEmail = $atPos !== false && $atPos > 1
        ? substr($email, 0, 2) . '***' . substr($email, $atPos)
        : '***';
    $nameParts = explode(' ', trim((string)($order['customer']['name'] ?? 'Customer')));
    $maskedName = $nameParts[0] . (isset($nameParts[1]) ? ' ' . substr($nameParts[1], 0, 1) . '.' : '');
    $masked['customer'] = [
        'name' => $maskedName,
        'email' => $maskedEmail,
        'phone' => '***',
        'address' => 'Protected — Sign in to view full delivery address'
    ];
    return $masked;
}

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$apiPos  = strpos($uriPath, '/api/');
$route   = $apiPos !== false ? substr($uriPath, $apiPos + 5) : trim((string)($_GET['route'] ?? ''), '/');
$route   = trim($route, '/');
$parts   = $route === '' ? [] : explode('/', $route);
$method  = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

enforceCsrfHeader($method);

$resource = $parts[0] ?? '';
$id       = isset($parts[1]) ? urldecode($parts[1]) : null;
$sub      = $parts[2] ?? null;

if ($resource === 'health' || $resource === '') {
    respond(200, [
        'ok' => true,
        'engine' => 'php',
        'timestamp' => gmdate('c')
    ]);
}

$secret = getSecretKey($secretFile);
$db     = readDb($dbFile);
$clientIp = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';

if ($resource === 'bootstrap' && $method === 'GET') {
    respond(200, [
        'ok' => true,
        'categories' => $db['categories'] ?? [],
        'products' => $db['products'] ?? [],
        'coupons' => array_values(array_filter($db['coupons'] ?? [], fn($c) => !empty($c['active'])))
    ]);
}

if ($resource === 'auth') {
    if ($id === 'me' && $method === 'GET') {
        $u = requireAuth($db, $secret);
        respond(200, [
            'ok' => true,
            'user' => ['id' => $u['id'], 'name' => $u['name'], 'email' => $u['email'], 'role' => $u['role']]
        ]);
    }

    if ($id === 'login' && $method === 'POST') {
        checkLoginRateLimit($rateFile, $clientIp);
        $body  = getJsonInput(16384);
        $email = strtolower(cleanText($body['email'] ?? '', 180));
        $pass  = (string)($body['password'] ?? '');

        if ($email === '' || $pass === '' || strlen($pass) > 200) {
            respond(400, ['ok' => false, 'error' => 'Email and password are required.']);
        }

        foreach ($db['users'] ?? [] as $u) {
            if (strtolower((string)$u['email']) === $email && verifyPasswordHash($pass, (string)($u['passwordHash'] ?? ''))) {
                recordLoginAttempt($rateFile, $clientIp, true);
                $safeUser = ['id' => $u['id'], 'name' => $u['name'], 'email' => $u['email'], 'role' => $u['role']];
                $token = issueToken($u, $secret);
                respond(200, ['ok' => true, 'user' => $safeUser, 'token' => $token]);
            }
        }

        recordLoginAttempt($rateFile, $clientIp, false);
        respond(401, ['ok' => false, 'error' => 'Invalid email or password.']);
    }

    if ($id === 'register' && $method === 'POST') {
        checkLoginRateLimit($rateFile, $clientIp);
        $body  = getJsonInput(16384);
        $name  = cleanText($body['name'] ?? '', 120);
        $email = strtolower(cleanText($body['email'] ?? '', 180));
        $pass  = (string)($body['password'] ?? '');

        if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($pass) < 8 || strlen($pass) > 200) {
            respond(400, ['ok' => false, 'error' => 'Valid name, email, and password (minimum 8 characters) required.']);
        }

        foreach ($db['users'] ?? [] as $u) {
            if (strtolower((string)$u['email']) === $email) {
                respond(409, ['ok' => false, 'error' => 'An account with this email already exists.']);
            }
        }

        $newUser = [
            'id' => 'usr-' . bin2hex(random_bytes(6)),
            'name' => $name,
            'email' => $email,
            'passwordHash' => hashPasswordPbkdf2($pass),
            'role' => 'customer'
        ];
        $db['users'][] = $newUser;
        writeDb($dbFile, $db);

        $safeUser = ['id' => $newUser['id'], 'name' => $newUser['name'], 'email' => $newUser['email'], 'role' => 'customer'];
        $token = issueToken($newUser, $secret);
        respond(201, ['ok' => true, 'user' => $safeUser, 'token' => $token]);
    }

    if ($id === 'change-password' && $method === 'POST') {
        $authUser = requireAuth($db, $secret);
        $body = getJsonInput(16384);
        $currentPass = (string)($body['currentPassword'] ?? '');
        $newPass = (string)($body['newPassword'] ?? '');

        if (strlen($newPass) < 8 || strlen($newPass) > 200) {
            respond(400, ['ok' => false, 'error' => 'New password must be between 8 and 200 characters.']);
        }
        if (!verifyPasswordHash($currentPass, (string)($authUser['passwordHash'] ?? ''))) {
            respond(401, ['ok' => false, 'error' => 'Current password is incorrect.']);
        }

        foreach ($db['users'] as &$u) {
            if ($u['id'] === $authUser['id']) {
                $u['passwordHash'] = hashPasswordPbkdf2($newPass);
                $updatedUser = $u;
                break;
            }
        }
        unset($u);
        writeDb($dbFile, $db);
        $token = issueToken($updatedUser, $secret);
        respond(200, ['ok' => true, 'token' => $token]);
    }
}

if ($resource === 'upload' && $method === 'POST') {
    requireAdmin($db, $secret);
    $allowedTypes = [
        IMAGETYPE_PNG  => 'png',
        IMAGETYPE_JPEG => 'jpg',
        IMAGETYPE_WEBP => 'webp',
        IMAGETYPE_GIF  => 'gif'
    ];
    $maxBytes = 5 * 1024 * 1024;

    $binary = '';
    if (!empty($_FILES['file']) && $_FILES['file']['error'] === UPLOAD_ERR_OK) {
        if ((int)$_FILES['file']['size'] > $maxBytes) {
            respond(413, ['ok' => false, 'error' => 'Image exceeds 5MB upload limit.']);
        }
        $binary = (string)file_get_contents($_FILES['file']['tmp_name']);
    } else {
        $body = getJsonInput(7340032);
        $dataUrl = (string)($body['dataUrl'] ?? '');
        if (preg_match('~^data:image/[a-zA-Z0-9.+-]+;base64,(.+)$~', $dataUrl, $m)) {
            $decoded = base64_decode($m[1], true);
            if ($decoded !== false) {
                $binary = $decoded;
            }
        }
    }

    if ($binary === '' || strlen($binary) > $maxBytes) {
        respond(400, ['ok' => false, 'error' => 'Valid image payload up to 5MB required.']);
    }

    $imgInfo = @getimagesizefromstring($binary);
    if ($imgInfo === false || $imgInfo[0] < 1 || $imgInfo[1] < 1 || !isset($allowedTypes[$imgInfo[2]])) {
        respond(400, ['ok' => false, 'error' => 'Invalid or unsupported image binary. Allowed: PNG, JPG, WEBP, GIF.']);
    }

    $ext = $allowedTypes[$imgInfo[2]];
    $filename = 'img-' . gmdate('Ymd-His') . '-' . bin2hex(random_bytes(5)) . '.' . $ext;
    file_put_contents($uploadDir . '/' . $filename, $binary, LOCK_EX);
    respond(201, ['ok' => true, 'url' => 'assets/images/uploads/' . $filename]);
}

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
        $body = getJsonInput(16384);
        $author = cleanText($body['author'] ?? 'Verified Buyer', 80) ?: 'Verified Buyer';
        $rating = max(1, min(5, (int)($body['rating'] ?? 5)));
        $comment = cleanText($body['comment'] ?? '', 600);
        if ($comment === '') {
            respond(400, ['ok' => false, 'error' => 'Review comment cannot be empty.']);
        }
        foreach ($db['products'] as &$p) {
            if ($p['id'] === $id) {
                if (!isset($p['reviews']) || !is_array($p['reviews'])) $p['reviews'] = [];
                $rev = [
                    'id' => 'rev-' . bin2hex(random_bytes(4)),
                    'author' => $author,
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

    requireAdmin($db, $secret);

    if ($method === 'POST' && $id === null) {
        $body = getJsonInput(65536);
        $name = cleanText($body['name'] ?? '', 180);
        if ($name === '') {
            respond(400, ['ok' => false, 'error' => 'Product name is required.']);
        }
        $specs = [];
        if (is_array($body['specs'] ?? null)) {
            foreach ($body['specs'] as $k => $v) {
                $ck = cleanText($k, 80);
                if ($ck !== '') $specs[$ck] = cleanText($v, 220);
            }
        }
        $newProd = [
            'id' => 'prod-' . bin2hex(random_bytes(5)),
            'sku' => cleanText($body['sku'] ?? ('NX-' . strtoupper(bin2hex(random_bytes(2)))), 40),
            'name' => $name,
            'category' => cleanText($body['category'] ?? 'components', 40),
            'brand' => cleanText($body['brand'] ?? 'NEXUS LABS', 80),
            'price' => round(max(0, (float)($body['price'] ?? 0)), 2),
            'originalPrice' => round(max(0, (float)($body['originalPrice'] ?? ($body['price'] ?? 0))), 2),
            'stock' => max(0, (int)($body['stock'] ?? 0)),
            'rating' => 5.0,
            'reviewCount' => 1,
            'featured' => !empty($body['featured']),
            'badge' => cleanText($body['badge'] ?? '', 30),
            'image' => cleanText($body['image'] ?? 'assets/images/prod-laptop.png', 500),
            'shortDesc' => cleanText($body['shortDesc'] ?? '', 300),
            'description' => cleanText($body['description'] ?? '', 2000),
            'specs' => $specs,
            'options' => is_array($body['options'] ?? null) ? $body['options'] : [],
            'reviews' => []
        ];
        array_unshift($db['products'], $newProd);
        writeDb($dbFile, $db);
        respond(201, ['ok' => true, 'product' => $newProd]);
    }

    if (($method === 'PUT' || $method === 'PATCH') && $id !== null) {
        $body = getJsonInput(65536);
        foreach ($db['products'] as &$p) {
            if ($p['id'] === $id) {
                $limits = ['sku' => 40, 'name' => 180, 'category' => 40, 'brand' => 80, 'badge' => 30, 'image' => 500, 'shortDesc' => 300, 'description' => 2000];
                foreach ($limits as $f => $len) {
                    if (array_key_exists($f, $body)) $p[$f] = cleanText($body[$f], $len);
                }
                if (array_key_exists('price', $body)) $p['price'] = round(max(0, (float)$body['price']), 2);
                if (array_key_exists('originalPrice', $body)) $p['originalPrice'] = round(max(0, (float)$body['originalPrice']), 2);
                if (array_key_exists('stock', $body)) $p['stock'] = max(0, (int)$body['stock']);
                if (array_key_exists('featured', $body)) $p['featured'] = !empty($body['featured']);
                if (array_key_exists('specs', $body) && is_array($body['specs'])) {
                    $specs = [];
                    foreach ($body['specs'] as $k => $v) {
                        $ck = cleanText($k, 80);
                        if ($ck !== '') $specs[$ck] = cleanText($v, 220);
                    }
                    $p['specs'] = $specs;
                }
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

if ($resource === 'orders') {
    if ($method === 'GET') {
        $authUser = authenticateUser($db, $secret);
        if ($id !== null) {
            foreach ($db['orders'] as $o) {
                if (strcasecmp((string)$o['id'], $id) === 0) {
                    $isOwner = $authUser !== null && (
                        ($authUser['role'] ?? '') === 'admin' ||
                        strcasecmp((string)($o['customer']['email'] ?? ''), (string)$authUser['email']) === 0
                    );
                    respond(200, ['ok' => true, 'order' => $isOwner ? $o : maskOrderForPublic($o)]);
                }
            }
            respond(404, ['ok' => false, 'error' => 'Order not found.']);
        }

        if ($authUser === null) {
            respond(401, ['ok' => false, 'error' => 'Sign in required to view order history.']);
        }

        $emailFilter = strtolower(trim((string)($_GET['email'] ?? '')));
        if (($authUser['role'] ?? '') !== 'admin') {
            $emailFilter = strtolower((string)$authUser['email']);
        }
        $orders = $db['orders'] ?? [];
        if ($emailFilter !== '') {
            $orders = array_values(array_filter($orders, fn($o) => strtolower((string)($o['customer']['email'] ?? '')) === $emailFilter));
        }
        respond(200, ['ok' => true, 'orders' => $orders]);
    }

    if ($method === 'POST') {
        $body  = getJsonInput(65536);
        $rawItems = $body['items'] ?? [];
        if (!is_array($rawItems) || count($rawItems) === 0 || count($rawItems) > 50) {
            respond(400, ['ok' => false, 'error' => 'Order must contain between 1 and 50 items.']);
        }

        $custName = cleanText($body['customer']['name'] ?? '', 120);
        $custEmail = strtolower(cleanText($body['customer']['email'] ?? '', 180));
        $custPhone = cleanText($body['customer']['phone'] ?? '', 40);
        $custAddr = cleanText($body['customer']['address'] ?? '', 300);

        if ($custName === '' || !filter_var($custEmail, FILTER_VALIDATE_EMAIL) || $custAddr === '') {
            respond(400, ['ok' => false, 'error' => 'Valid customer name, email, and delivery address are required.']);
        }

        $validatedItems = [];
        $subtotal = 0.0;

        foreach ($rawItems as $item) {
            $pid = (string)($item['productId'] ?? '');
            $qty = (int)($item['qty'] ?? 0);
            $variantReq = cleanText($item['variant'] ?? 'Standard Edition', 180);
            if ($qty < 1 || $qty > 99) {
                respond(400, ['ok' => false, 'error' => 'Invalid item quantity.']);
            }
            $matchedProd = null;
            foreach ($db['products'] as &$p) {
                if ($p['id'] === $pid) {
                    if ((int)$p['stock'] < $qty) {
                        respond(400, ['ok' => false, 'error' => "Insufficient stock for {$p['name']} (available: {$p['stock']})."]);
                    }
                    $matchedProd = &$p;
                    break;
                }
            }
            unset($p);
            if ($matchedProd === null) {
                respond(400, ['ok' => false, 'error' => 'One or more items no longer exist.']);
            }

            $delta = 0.0;
            foreach ($matchedProd['options'] ?? [] as $opt) {
                foreach ($opt['choices'] ?? [] as $ch) {
                    $lbl = (string)($ch['label'] ?? '');
                    if ($lbl !== '' && strpos($variantReq, $lbl) !== false) {
                        $delta += (float)($ch['priceDelta'] ?? 0);
                        break;
                    }
                }
            }

            $unitPrice = round((float)$matchedProd['price'] + $delta, 2);
            $matchedProd['stock'] = max(0, (int)$matchedProd['stock'] - $qty);
            $subtotal += $unitPrice * $qty;

            $validatedItems[] = [
                'productId' => $matchedProd['id'],
                'name' => $matchedProd['name'],
                'variant' => $variantReq,
                'price' => $unitPrice,
                'qty' => $qty,
                'image' => $matchedProd['image']
            ];
            unset($matchedProd);
        }

        $subtotal = round($subtotal, 2);
        $couponCode = strtoupper(cleanText($body['couponCode'] ?? '', 32));
        $discount = 0.0;
        if ($couponCode !== '') {
            foreach ($db['coupons'] ?? [] as $c) {
                if (!empty($c['active']) && strtoupper((string)$c['code']) === $couponCode && $subtotal >= (float)($c['minSubtotal'] ?? 0)) {
                    $rawDisc = ($c['type'] ?? 'percent') === 'percent'
                        ? $subtotal * ((float)$c['value'] / 100.0)
                        : (float)$c['value'];
                    $discount = min($subtotal, round($rawDisc, 2));
                    break;
                }
            }
            if ($discount <= 0.0) {
                $couponCode = '';
            }
        }

        $afterDisc = max(0.0, $subtotal - $discount);
        $shippingMethod = ($body['shippingMethod'] ?? 'standard') === 'express' ? 'express' : 'standard';
        $reqPay = (string)($body['paymentMethod'] ?? 'card');
        $paymentMethod = in_array($reqPay, ['card', 'qr', 'cod'], true) ? $reqPay : 'card';
        $shippingCost = ($afterDisc > 0 && $shippingMethod === 'express' && $afterDisc < 500.0) ? 25.0 : 0.0;
        $tax = round($afterDisc * 0.08, 2);
        $total = round($afterDisc + $shippingCost + $tax, 2);

        $orderId = 'NX-' . gmdate('Y') . '-' . random_int(1000, 9999);
        $newOrder = [
            'id' => $orderId,
            'createdAt' => gmdate('c'),
            'status' => 'Pending',
            'customer' => [
                'name' => $custName,
                'email' => $custEmail,
                'phone' => $custPhone,
                'address' => $custAddr
            ],
            'shippingMethod' => $shippingMethod,
            'paymentMethod' => $paymentMethod,
            'couponCode' => $couponCode,
            'subtotal' => $subtotal,
            'discount' => $discount,
            'shippingCost' => $shippingCost,
            'tax' => $tax,
            'total' => $total,
            'items' => $validatedItems
        ];
        array_unshift($db['orders'], $newOrder);
        writeDb($dbFile, $db);
        respond(201, ['ok' => true, 'order' => $newOrder]);
    }

    requireAdmin($db, $secret);

    if (($method === 'PATCH' || $method === 'PUT') && $id !== null) {
        $body = getJsonInput(8192);
        $allowedStatuses = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
        $newStatus = cleanText($body['status'] ?? '', 30);
        if (!in_array($newStatus, $allowedStatuses, true)) {
            respond(400, ['ok' => false, 'error' => 'Invalid fulfillment status.']);
        }
        foreach ($db['orders'] as &$o) {
            if ($o['id'] === $id) {
                $prevStatus = $o['status'];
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

if ($resource === 'coupons') {
    requireAdmin($db, $secret);

    if ($method === 'GET') {
        respond(200, ['ok' => true, 'coupons' => $db['coupons'] ?? []]);
    }
    if ($method === 'POST') {
        $body = getJsonInput(8192);
        $code = preg_replace('~[^A-Z0-9_-]~', '', strtoupper(cleanText($body['code'] ?? '', 32)));
        if ($code === '') respond(400, ['ok' => false, 'error' => 'Valid alphanumeric coupon code is required.']);
        foreach ($db['coupons'] as $c) {
            if (strtoupper((string)$c['code']) === $code) {
                respond(409, ['ok' => false, 'error' => 'Coupon code already exists.']);
            }
        }
        $type = ($body['type'] ?? 'percent') === 'fixed' ? 'fixed' : 'percent';
        $val = max(1.0, (float)($body['value'] ?? 10));
        if ($type === 'percent' && $val > 90.0) {
            respond(400, ['ok' => false, 'error' => 'Percentage discount cannot exceed 90%.']);
        }
        $coupon = [
            'code' => $code,
            'type' => $type,
            'value' => $val,
            'minSubtotal' => max(0.0, (float)($body['minSubtotal'] ?? 0)),
            'active' => !array_key_exists('active', $body) || !empty($body['active']),
            'description' => cleanText($body['description'] ?? '', 180)
        ];
        $db['coupons'][] = $coupon;
        writeDb($dbFile, $db);
        respond(201, ['ok' => true, 'coupon' => $coupon]);
    }
    if ($method === 'PATCH' && $id !== null) {
        $body = getJsonInput(4096);
        foreach ($db['coupons'] as &$c) {
            if (strcasecmp((string)$c['code'], $id) === 0) {
                if (array_key_exists('active', $body)) $c['active'] = !empty($body['active']);
                writeDb($dbFile, $db);
                respond(200, ['ok' => true, 'coupon' => $c]);
            }
        }
        unset($c);
        respond(404, ['ok' => false, 'error' => 'Coupon not found.']);
    }
    if ($method === 'DELETE' && $id !== null) {
        $db['coupons'] = array_values(array_filter($db['coupons'], fn($c) => strcasecmp((string)$c['code'], $id) !== 0));
        writeDb($dbFile, $db);
        respond(200, ['ok' => true, 'deletedCode' => $id]);
    }
}

if ($resource === 'stats' && $method === 'GET') {
    requireAdmin($db, $secret);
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

if ($resource === 'db') {
    requireAdmin($db, $secret);
    if ($id === 'export' && $method === 'GET') {
        $export = $db;
        unset($export['users']);
        respond(200, ['ok' => true, 'data' => $export]);
    }
    if ($id === 'import' && $method === 'POST') {
        $body = getJsonInput(5242880);
        $incoming = $body['data'] ?? null;
        if (!is_array($incoming) || !isset($incoming['products']) || !is_array($incoming['products'])) {
            respond(400, ['ok' => false, 'error' => 'Invalid database backup payload.']);
        }
        $db['products'] = $incoming['products'];
        if (isset($incoming['categories']) && is_array($incoming['categories'])) $db['categories'] = $incoming['categories'];
        if (isset($incoming['coupons']) && is_array($incoming['coupons'])) $db['coupons'] = $incoming['coupons'];
        if (isset($incoming['orders']) && is_array($incoming['orders'])) $db['orders'] = $incoming['orders'];
        writeDb($dbFile, $db);
        respond(200, ['ok' => true]);
    }
}

respond(404, ['ok' => false, 'error' => 'Endpoint not found.']);
