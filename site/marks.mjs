// Chinese and Japanese have no spaces to break at. A line may end after a mark,
// or where the copy has a “|”; nowhere else in a heading.
export const phrases = text => text.split(/\||(?<=[。！？、，：；])(?![」』）|])/);
export const plain = text => text.replaceAll('|', '');
