const WINDOW_MS = 350;
const MIN_SEGMENT_PX = 10;
const MIN_REVERSALS = 2;
const PATH_TO_NET_RATIO = 1.8;

/**
 * Detects rapid back-and-forth mouse shaking while ignoring fast straight moves.
 */
export class ShakeDetector {
    constructor(thresholdPx = 220) {
        this._thresholdPx = thresholdPx;
        this._samples = [];
    }

    set threshold(value) {
        this._thresholdPx = Math.max(40, value);
    }

    reset() {
        this._samples = [];
    }

    /**
     * Record a pointer position sample.
     *
     * @param {number} x Logical X coordinate
     * @param {number} y Logical Y coordinate
     * @param {number} nowMs Monotonic timestamp in milliseconds
     * @returns {boolean} True when a shake gesture is detected
     */
    addSample(x, y, nowMs) {
        this._samples.push({x, y, t: nowMs});

        const cutoff = nowMs - WINDOW_MS;
        let dropCount = 0;
        while (dropCount < this._samples.length && this._samples[dropCount].t < cutoff)
            dropCount++;
        if (dropCount > 0)
            this._samples.splice(0, dropCount);

        if (this._samples.length < 4)
            return false;

        let totalDist = 0;
        let reversals = 0;
        let anchor = this._samples[0];
        let prevDx = 0;
        let prevDy = 0;
        let hasPrevDir = false;

        for (let i = 1; i < this._samples.length; i++) {
            const cur = this._samples[i];
            const stepDx = cur.x - this._samples[i - 1].x;
            const stepDy = cur.y - this._samples[i - 1].y;
            totalDist += Math.hypot(stepDx, stepDy);

            const segDx = cur.x - anchor.x;
            const segDy = cur.y - anchor.y;
            const segLen = Math.hypot(segDx, segDy);

            if (segLen >= MIN_SEGMENT_PX) {
                const nx = segDx / segLen;
                const ny = segDy / segLen;
                if (hasPrevDir) {
                    const dot = prevDx * nx + prevDy * ny;
                    if (dot < 0.0)
                        reversals++;
                }
                prevDx = nx;
                prevDy = ny;
                hasPrevDir = true;
                anchor = cur;
            }
        }

        if (reversals < MIN_REVERSALS || totalDist < this._thresholdPx)
            return false;

        const first = this._samples[0];
        const last = this._samples[this._samples.length - 1];
        const netDist = Math.hypot(last.x - first.x, last.y - first.y);

        return totalDist >= netDist * PATH_TO_NET_RATIO;
    }
}
