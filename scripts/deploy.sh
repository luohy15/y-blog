#!/bin/bash
set -e

AWS_PROFILE=${AWS_PROFILE:-}
PROFILE_FLAG=""
if [ -n "$AWS_PROFILE" ]; then
    PROFILE_FLAG="--profile $AWS_PROFILE"
fi

STATIC_DIR="dist"

if [ ! -d "$STATIC_DIR" ]; then
    echo "Error: dist directory not found. Run 'npm run build' first."
    exit 1
fi

echo "Deploying to S3 bucket: $WEB_BUCKET_NAME"

# Sync hashed assets with immutable long cache
aws s3 sync "$STATIC_DIR" "s3://$WEB_BUCKET_NAME" \
    $PROFILE_FLAG \
    --delete \
    --cache-control "public, max-age=31536000, immutable" \
    --exclude "*" \
    --include "assets/*"

# Sync other non-HTML files with long cache
aws s3 sync "$STATIC_DIR" "s3://$WEB_BUCKET_NAME" \
    $PROFILE_FLAG \
    --delete \
    --cache-control "public, max-age=31536000" \
    --exclude "assets/*" \
    --exclude "*.html" \
    --exclude "*.txt" \
    --exclude "*.xml" \
    --exclude "*.xsl"

# Sync HTML/TXT/XML files with short cache
aws s3 sync "$STATIC_DIR" "s3://$WEB_BUCKET_NAME" \
    $PROFILE_FLAG \
    --delete \
    --cache-control "public, max-age=3600" \
    --exclude "*" \
    --include "*.html" \
    --include "*.txt" \
    --include "*.xml" \
    --exclude "assets/*"

echo "Static files deployed!"

# The feed needs an explicit content type; it is regenerated hourly too.
if [ -f "$STATIC_DIR/feed.xml" ]; then
    aws s3 cp "$STATIC_DIR/feed.xml" "s3://$WEB_BUCKET_NAME/feed.xml" \
        $PROFILE_FLAG \
        --content-type "application/atom+xml; charset=utf-8" \
        --cache-control "public, max-age=3600"
    echo "Feed uploaded"
fi

# The feed stylesheet needs the XSLT MIME type for browsers to render the preview.
if [ -f "$STATIC_DIR/feed.xsl" ]; then
    aws s3 cp "$STATIC_DIR/feed.xsl" "s3://$WEB_BUCKET_NAME/feed.xsl" \
        $PROFILE_FLAG \
        --content-type "text/xsl; charset=utf-8" \
        --cache-control "public, max-age=3600"
    echo "Feed stylesheet uploaded"
fi

# Invalidate CloudFront cache
if [ -n "$CLOUDFRONT_DISTRIBUTION_ID" ]; then
    echo "Invalidating CloudFront cache..."
    aws cloudfront create-invalidation \
        $PROFILE_FLAG \
        --distribution-id $CLOUDFRONT_DISTRIBUTION_ID \
        --paths "/*" \
        --no-cli-pager
    echo "CloudFront cache invalidation started"
fi
