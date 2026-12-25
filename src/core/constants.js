// Shared world dimensions. Units are roughly metres.

export const SEG_LEN = 48;              // length of one streamed city block
export const LANE_W = 3.4;              // width of one running lane
export const ROAD_HALF = LANE_W * 1.5;  // 5.1 -> road is 10.2 wide, three lanes
export const LANE_X = [-LANE_W, 0, LANE_W];
export const LANE_DIR = [1, -1, 1];     // traffic direction per lane (left-hand traffic is a future tweak)

export const SIDEWALK_OUT = 8.1;        // facade line of buildings (kerb -> 5.1, footpath 5.1..8.1)
export const BLDG_DEPTH = 9;
export const STOREY = 3;

export const VIEW_BEHIND = 1;           // blocks kept behind the camera
export const VIEW_AHEAD = 3;            // blocks kept ahead of the camera
