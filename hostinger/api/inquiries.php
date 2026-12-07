<?php
/**
 * Avora Library — Hostinger Contact & Inquiry Handler
 * Replaces Next.js POST /api/contact when running on Hostinger Shared Hosting (PHP).
 */

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Method not allowed. Use POST.']);
    exit;
}

$raw = file_get_contents('php://input');
$data = json_decode($raw, true);
if (!is_array($data)) {
    $data = $_POST;
}

// Honeypot spam guard
if (!empty($data['website']) || !empty($data['hp'])) {
    echo json_encode(['success' => true, 'message' => 'Inquiry received.']);
    exit;
}

function clean_header_value($str) {
    return trim(str_replace(["\r", "\n", "%0a", "%0d"], '', (string)$str));
}

$name = clean_header_value($data['name'] ?? '');
$email = clean_header_value($data['email'] ?? '');
$topic = clean_header_value($data['topic'] ?? 'support');
$subject = clean_header_value($data['subject'] ?? ("Inquiry from " . $name));
$message = trim((string)($data['message'] ?? ''));

if ($name === '' || $email === '' || $message === '') {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Name, email, and message are required.']);
    exit;
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Please enter a valid email address.']);
    exit;
}

$submissionId = 'inq_' . time() . '_' . substr(bin2hex(random_bytes(4)), 0, 6);
$record = [
    'id' => $submissionId,
    'name' => $name,
    'email' => $email,
    'topic' => $topic,
    'subject' => $subject,
    'message' => $message,
    'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
    'createdAt' => gmdate('c'),
];

// Persist locally into protected _submissions directory (never wiped by CI/CD)
$storeDir = __DIR__ . '/_submissions';
if (!is_dir($storeDir)) {
    @mkdir($storeDir, 0750, true);
}
@file_put_contents(
    $storeDir . '/inquiries.jsonl',
    json_encode($record, JSON_UNESCAPED_UNICODE) . PHP_EOL,
    FILE_APPEND | LOCK_EX
);

// Dispatch email alert via Hostinger PHP mail()
$host = preg_replace('/[^a-zA-Z0-9.-]/', '', $_SERVER['HTTP_HOST'] ?? 'avoralibrary.com');
$to = 'support@avoralibrary.com';
$fromDomain = preg_replace('/^www\./i', '', $host);
$mailSubject = '[Avora Support - ' . strtoupper($topic) . '] ' . $subject;

$bodyText = "New Inquiry Submitted on Avora Library\r\n"
    . "========================================\r\n"
    . "Submission ID: {$submissionId}\r\n"
    . "Topic: {$topic}\r\n"
    . "Name: {$name}\r\n"
    . "Email: {$email}\r\n"
    . "Time (UTC): " . gmdate('Y-m-d H:i:s') . "\r\n\r\n"
    . "Message:\r\n{$message}\r\n";

$headers = "MIME-Version: 1.0\r\n"
    . "Content-Type: text/plain; charset=UTF-8\r\n"
    . "From: Avora Library <noreply@{$fromDomain}>\r\n"
    . "Reply-To: {$name} <{$email}>\r\n";

$mailSent = @mail($to, $mailSubject, $bodyText, $headers);

echo json_encode([
    'success' => true,
    'submissionId' => $submissionId,
    'emailDispatched' => (bool)$mailSent,
    'message' => 'Your inquiry has been received! Our team typically replies within 24 hours.',
]);
