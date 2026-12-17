import styles from '../inputs/omatsuri/styles.js';
export async function triangle(input){
  const {borderWidth,borderColor}=styles(input);
  return {borderWidth,borderColor};
}
